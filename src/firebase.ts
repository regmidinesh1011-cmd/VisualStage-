import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  clampText,
  FIELD_LIMITS,
  formatSecurityEventPayload,
  normalizeLibraryStatus,
  sanitizeAnalysisSnapshotForFirestore,
  sanitizeAvatarUrl,
  sanitizeCostumeForBlueprint,
  sanitizeId,
  sanitizeSkillForBlueprint,
  sanitizeYoutubeHandle,
} from './lib/validation';
import type {
  AccountStatus,
  AuthProviderKind,
  ChannelAnalysisRecord,
  ChannelAnalysisResult,
  CharacterArchetype,
  CharacterCostume,
  LibraryItemStatus,
  ProductionSkill,
  SecurityEvent,
  SecurityEventType,
  SecurityTier,
  UserProfile,
  UserRole,
  VideoProduction,
  VideoProductionRecord,
  VoicePersona,
} from './types';

export const ADMIN_BOOTSTRAP_EMAIL = 'dineshregmi064@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence fallback in restricted iframe storage contexts
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function detectAuthProvider(user: User): AuthProviderKind {
  const hasGoogle = user.providerData.some((p) => p.providerId === 'google.com');
  return hasGoogle ? 'google' : 'password';
}

export async function getAuthorizedHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in to continue.');
  }
  const token = await user.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUpWithEmail(displayName: string, email: string, password: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const safeName = clampText(displayName, FIELD_LIMITS.displayNameMax, 'VisualStage Creator');
  await updateProfile(cred.user, { displayName: safeName });
  await sendEmailVerification(cred.user);
  return cred;
}

export async function resendVerificationEmail(user: User) {
  await sendEmailVerification(user);
}

export async function sendPasswordReset(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutCreator(uid?: string) {
  if (uid && auth.currentUser?.emailVerified) {
    try {
      await recordSecurityEvent(
        uid,
        'sign_out',
        'Signed out of VisualStage studio session.',
        'verified'
      );
    } catch {
      // Do not block sign-out if audit write fails
    }
  }
  await signOut(auth);
}

function mapUserProfileDoc(
  data: Record<string, unknown>,
  fallbackUid: string,
  fallbackName: string,
  fallbackEmail: string,
  fallbackRole: UserRole,
  fallbackProvider: AuthProviderKind
): UserProfile {
  return {
    uid: String(data.uid || fallbackUid),
    displayName: String(data.displayName || fallbackName),
    email: String(data.email || fallbackEmail),
    bio: typeof data.bio === 'string' ? data.bio : '',
    youtubeHandle:
      typeof data.youtubeHandle === 'string' ? data.youtubeHandle : '@DRnpsports1011',
    avatarUrl:
      typeof data.avatarUrl === 'string'
        ? sanitizeAvatarUrl(data.avatarUrl)
        : 'preset:crimson',
    defaultCharacter: (data.defaultCharacter as CharacterArchetype) || 'alex',
    defaultVoice: (data.defaultVoice as VoicePersona) || 'Kore',
    role: (data.role as UserRole) || fallbackRole,
    authProvider: (data.authProvider as AuthProviderKind) || fallbackProvider,
    accountStatus: (data.accountStatus as AccountStatus) || 'active',
    securityTier: (data.securityTier as SecurityTier) || 'standard',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    lastLoginAt: timestampToIso(data.lastLoginAt),
  };
}

export async function syncUserProfileOnSignIn(user: User): Promise<UserProfile> {
  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    const isBootstrapAdmin =
      user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && user.emailVerified;

    const fallbackName = clampText(
      user.displayName || user.email?.split('@')[0] || 'Creator',
      FIELD_LIMITS.displayNameMax,
      'Creator'
    );
    const fallbackEmail = clampText(user.email || 'unknown@example.com', FIELD_LIMITS.emailMax);
    const fallbackProvider = detectAuthProvider(user);
    const fallbackRole: UserRole = isBootstrapAdmin ? 'admin' : 'creator';

    if (!snap.exists()) {
      const initialAvatar =
        user.photoURL && user.photoURL.startsWith('https://')
          ? sanitizeAvatarUrl(user.photoURL)
          : 'preset:crimson';

      await setDoc(ref, {
        uid,
        displayName: fallbackName,
        email: fallbackEmail,
        bio: 'YouTube creator producing 3D visual breakdowns, sourced commentary, and live topic updates.',
        youtubeHandle: '@DRnpsports1011',
        avatarUrl: initialAvatar,
        defaultCharacter: 'alex',
        defaultVoice: 'Kore',
        role: fallbackRole,
        authProvider: fallbackProvider,
        accountStatus: 'active',
        securityTier: 'standard',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });

      const createdSnap = await getDoc(ref);
      const data = createdSnap.data() ?? {};

      await recordSecurityEvent(
        uid,
        fallbackProvider === 'google' ? 'sign_in' : 'sign_up',
        `Account initialized and verified via ${fallbackProvider === 'google' ? 'Google OAuth' : 'Email verification'}.`,
        'verified'
      );

      return mapUserProfileDoc(
        data,
        uid,
        fallbackName,
        fallbackEmail,
        fallbackRole,
        fallbackProvider
      );
    }

    const existingData = snap.data();
    const accountStatus = (existingData.accountStatus as AccountStatus) || 'active';

    if (accountStatus !== 'locked') {
      await updateDoc(ref, {
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    }

    const mapped = mapUserProfileDoc(
      existingData,
      uid,
      fallbackName,
      fallbackEmail,
      fallbackRole,
      fallbackProvider
    );
    return {
      ...mapped,
      lastLoginAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileDetails(
  uid: string,
  patch: {
    displayName: string;
    bio: string;
    youtubeHandle: string;
    avatarUrl: string;
    defaultCharacter: CharacterArchetype;
    defaultVoice: VoicePersona;
  }
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      displayName: clampText(patch.displayName, FIELD_LIMITS.displayNameMax, 'Creator'),
      bio: clampText(patch.bio, FIELD_LIMITS.bioMax, ''),
      youtubeHandle: sanitizeYoutubeHandle(patch.youtubeHandle),
      avatarUrl: sanitizeAvatarUrl(patch.avatarUrl),
      defaultCharacter: patch.defaultCharacter,
      defaultVoice: patch.defaultVoice,
      updatedAt: serverTimestamp(),
    });
    await recordSecurityEvent(
      safeUid,
      'security_setting_updated',
      'Updated creator profile identity and studio defaults.',
      'verified'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordSecurityEvent(
  uid: string,
  eventType: SecurityEventType,
  summary: string,
  status: 'verified' | 'warning' | 'blocked'
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const eventId = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${safeUid}/securityEvents/${eventId}`;
  try {
    const payload = formatSecurityEventPayload(eventId, safeUid, eventType, summary, status);
    await setDoc(doc(db, 'users', safeUid, 'securityEvents', eventId), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadUserSecurityEvents(uid: string): Promise<SecurityEvent[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/securityEvents`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'securityEvents'),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || safeUid),
          eventType: data.eventType as SecurityEventType,
          summary: String(data.summary || ''),
          status: (data.status as SecurityEvent['status']) || 'verified',
          clientInfo: String(data.clientInfo || ''),
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 25);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserSecuritySettings(
  uid: string,
  patch: { displayName: string; securityTier: SecurityTier }
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      displayName: clampText(patch.displayName, FIELD_LIMITS.displayNameMax, 'Creator'),
      securityTier: patch.securityTier,
      updatedAt: serverTimestamp(),
    });
    await recordSecurityEvent(
      safeUid,
      'security_setting_updated',
      `Updated profile security posture to ${patch.securityTier} verification mode.`,
      'verified'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserCustomSkills(uid: string): Promise<ProductionSkill[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/skills`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'skills'),
      where('ownerId', '==', safeUid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        name: String(data.name || ''),
        category: String(data.category || 'Custom Skill'),
        channelTag: typeof data.channelTag === 'string' ? data.channelTag : '',
        status: normalizeLibraryStatus(typeof data.status === 'string' ? data.status : 'active'),
        description: String(data.description || ''),
        hookFormula: String(data.hookFormula || ''),
        pacing: data.pacing as ProductionSkill['pacing'],
        citationDensity: data.citationDensity as ProductionSkill['citationDensity'],
        defaultLayout: data.defaultLayout as ProductionSkill['defaultLayout'],
        characterArchetype: data.characterArchetype as ProductionSkill['characterArchetype'],
        voiceName: data.voiceName as ProductionSkill['voiceName'],
        voiceStyle: String(data.voiceStyle || ''),
        visualAccent: String(data.visualAccent || '#ef4444'),
        isCustom: true,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserCustomSkill(uid: string, skill: ProductionSkill): Promise<ProductionSkill> {
  const safeUid = sanitizeId(uid, 'user');
  const payload = sanitizeSkillForBlueprint(skill, safeUid);
  const path = `users/${safeUid}/skills/${payload.id}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'skills', payload.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordSecurityEvent(
      safeUid,
      'skill_saved',
      `Saved custom production skill "${payload.name}" to Library.`,
      'verified'
    );
    return {
      ...skill,
      id: payload.id,
      name: payload.name,
      category: payload.category,
      channelTag: payload.channelTag,
      status: payload.status,
      description: payload.description,
      hookFormula: payload.hookFormula,
      voiceStyle: payload.voiceStyle,
      visualAccent: payload.visualAccent,
      isCustom: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserCustomSkill(
  uid: string,
  skill: ProductionSkill
): Promise<ProductionSkill> {
  const safeUid = sanitizeId(uid, 'user');
  const payload = sanitizeSkillForBlueprint(skill, safeUid);
  const path = `users/${safeUid}/skills/${payload.id}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'skills', payload.id), {
      name: payload.name,
      category: payload.category,
      channelTag: payload.channelTag,
      status: payload.status,
      description: payload.description,
      hookFormula: payload.hookFormula,
      pacing: payload.pacing,
      citationDensity: payload.citationDensity,
      defaultLayout: payload.defaultLayout,
      characterArchetype: payload.characterArchetype,
      voiceName: payload.voiceName,
      voiceStyle: payload.voiceStyle,
      visualAccent: payload.visualAccent,
      updatedAt: serverTimestamp(),
    });
    return {
      ...skill,
      ...payload,
      isCustom: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserCustomSkillStatus(
  uid: string,
  skillId: string,
  status: LibraryItemStatus
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeSkillId = sanitizeId(skillId, 'skill');
  const path = `users/${safeUid}/skills/${safeSkillId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'skills', safeSkillId), {
      status: normalizeLibraryStatus(status),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserCustomSkill(uid: string, skillId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeSkillId = sanitizeId(skillId, 'skill');
  const path = `users/${safeUid}/skills/${safeSkillId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'skills', safeSkillId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserAnalyses(uid: string): Promise<ChannelAnalysisRecord[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/analyses`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'analyses'),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || safeUid),
          channelInput: String(data.channelInput || ''),
          channelName: String(data.channelName || ''),
          topic: String(data.topic || ''),
          niche: String(data.niche || ''),
          audienceProfile: String(data.audienceProfile || ''),
          contentStrengths: Array.isArray(data.contentStrengths)
            ? (data.contentStrengths as string[])
            : [],
          retentionOpportunities: Array.isArray(data.retentionOpportunities)
            ? (data.retentionOpportunities as string[])
            : [],
          contentGaps: Array.isArray(data.contentGaps) ? (data.contentGaps as string[]) : [],
          suggestedTitles: Array.isArray(data.suggestedTitles)
            ? (data.suggestedTitles as Array<{ title: string; angle: string }>)
            : [],
          topicUpdates: Array.isArray(data.topicUpdates)
            ? (data.topicUpdates as ChannelAnalysisRecord['topicUpdates'])
            : [],
          sources: Array.isArray(data.sources)
            ? (data.sources as ChannelAnalysisRecord['sources'])
            : [],
          recommendedSkillId: String(data.recommendedSkillId || ''),
          recommendationReason: String(data.recommendationReason || ''),
          sourceCount: Number(data.sourceCount || 0),
          updateCount: Number(data.updateCount || 0),
          status: normalizeLibraryStatus(typeof data.status === 'string' ? data.status : 'active'),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt || data.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserAnalysis(
  uid: string,
  channelInput: string,
  topic: string,
  analysis: ChannelAnalysisResult
): Promise<string> {
  const safeUid = sanitizeId(uid, 'user');
  const analysisId = `an-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `users/${safeUid}/analyses/${analysisId}`;
  try {
    const payload = sanitizeAnalysisSnapshotForFirestore(
      analysisId,
      safeUid,
      channelInput,
      topic,
      analysis
    );
    await setDoc(doc(db, 'users', safeUid, 'analyses', analysisId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return analysisId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserAnalysisStatus(
  uid: string,
  analysisId: string,
  status: LibraryItemStatus
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeId = sanitizeId(analysisId, 'an');
  const path = `users/${safeUid}/analyses/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'analyses', safeId), {
      status: normalizeLibraryStatus(status),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserAnalysis(uid: string, analysisId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeId = sanitizeId(analysisId, 'an');
  const path = `users/${safeUid}/analyses/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'analyses', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveUserProductionRecord(
  uid: string,
  production: VideoProduction
): Promise<string> {
  const safeUid = sanitizeId(uid, 'user');
  const prodId = sanitizeId(production.id, 'prod');
  const path = `users/${safeUid}/productions/${prodId}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'productions', prodId), {
      id: prodId,
      ownerId: safeUid,
      channelName: clampText(production.channelName, FIELD_LIMITS.channelNameMax, 'Creator Studio'),
      topic: clampText(production.topic, FIELD_LIMITS.topicMax, 'Video Topic'),
      videoTitle: clampText(production.videoTitle, FIELD_LIMITS.videoTitleMax, '3D Production'),
      skillId: sanitizeId(production.skillId, 'skill'),
      skillName: clampText(production.skillName, FIELD_LIMITS.skillNameMax, 'Creator Skill'),
      characterArchetype: production.characterArchetype,
      voiceName: production.voiceName,
      sceneCount: Math.max(1, Math.min(20, production.scenes.length)),
      sourceCount: Math.max(0, Math.min(100, production.sources.length)),
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return prodId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markUserProductionExported(uid: string, productionId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeProdId = sanitizeId(productionId, 'prod');
  const path = `users/${safeUid}/productions/${safeProdId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'productions', safeProdId), {
      status: 'exported',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserProductions(uid: string): Promise<VideoProductionRecord[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/productions`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'productions'),
      where('ownerId', '==', safeUid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || safeUid),
          channelName: String(data.channelName || ''),
          topic: String(data.topic || ''),
          videoTitle: String(data.videoTitle || ''),
          skillId: String(data.skillId || ''),
          skillName: String(data.skillName || ''),
          characterArchetype: data.characterArchetype as VideoProductionRecord['characterArchetype'],
          voiceName: data.voiceName as VideoProductionRecord['voiceName'],
          sceneCount: Number(data.sceneCount || 1),
          sourceCount: Number(data.sourceCount || 0),
          status: (data.status as 'draft' | 'exported') || 'draft',
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 25);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return mapUserProfileDoc(
        data,
        d.id,
        'Creator',
        '',
        'creator',
        'google'
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserGovernance(
  targetUid: string,
  patch: { role?: UserRole; accountStatus?: AccountStatus }
): Promise<void> {
  const safeTarget = sanitizeId(targetUid, 'user');
  const path = `users/${safeTarget}`;
  try {
    await updateDoc(doc(db, 'users', safeTarget), {
      ...(patch.role ? { role: patch.role } : {}),
      ...(patch.accountStatus ? { accountStatus: patch.accountStatus } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserCostumes(uid: string): Promise<CharacterCostume[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/costumes`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'costumes'),
      where('ownerId', '==', safeUid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || safeUid),
          name: String(data.name || 'Custom Costume'),
          baseArchetype: (data.baseArchetype as CharacterArchetype) || 'alex',
          templateId: (data.templateId as CharacterCostume['templateId']) || 'broadcast_suit',
          outfitStyle: (data.outfitStyle as CharacterCostume['outfitStyle']) || 'suit',
          headwear: (data.headwear as CharacterCostume['headwear']) || 'headset',
          eyewear: (data.eyewear as CharacterCostume['eyewear']) || 'none',
          suitColor: String(data.suitColor || '#1e293b'),
          shirtColor: String(data.shirtColor || '#f1f5f9'),
          accentColor: String(data.accentColor || '#ef4444'),
          skinColor: String(data.skinColor || '#d9a07e'),
          hairColor: String(data.hairColor || '#231f20'),
          badgeText: String(data.badgeText || ''),
          photoMode: (data.photoMode as CharacterCostume['photoMode']) || 'none',
          photoRefId: String(data.photoRefId || ''),
          isBuiltIn: false,
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt || data.createdAt),
        };
      })
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || '').getTime() - new Date(a.updatedAt || a.createdAt || '').getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserCostume(
  uid: string,
  costume: CharacterCostume
): Promise<CharacterCostume> {
  const safeUid = sanitizeId(uid, 'user');
  const payload = sanitizeCostumeForBlueprint(costume, safeUid);
  const path = `users/${safeUid}/costumes/${payload.id}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'costumes', payload.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ...payload,
      isBuiltIn: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserCostume(
  uid: string,
  costume: CharacterCostume
): Promise<CharacterCostume> {
  const safeUid = sanitizeId(uid, 'user');
  const payload = sanitizeCostumeForBlueprint(costume, safeUid);
  const path = `users/${safeUid}/costumes/${payload.id}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'costumes', payload.id), {
      name: payload.name,
      baseArchetype: payload.baseArchetype,
      templateId: payload.templateId,
      outfitStyle: payload.outfitStyle,
      headwear: payload.headwear,
      eyewear: payload.eyewear,
      suitColor: payload.suitColor,
      shirtColor: payload.shirtColor,
      accentColor: payload.accentColor,
      skinColor: payload.skinColor,
      hairColor: payload.hairColor,
      badgeText: payload.badgeText,
      photoMode: payload.photoMode,
      photoRefId: payload.photoRefId,
      updatedAt: serverTimestamp(),
    });
    return {
      ...costume,
      ...payload,
      isBuiltIn: false,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserCostume(uid: string, costumeId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeId = sanitizeId(costumeId, 'costume');
  const path = `users/${safeUid}/costumes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'costumes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
