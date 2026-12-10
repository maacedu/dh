import { getApps, initializeApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
export const firebaseProjectId = firebaseConfig.projectId;
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

export function getProvisioningAuth(): Auth {
  const existing = getApps().find((a) => a.name === 'driver-provision');
  const provApp = existing ?? initializeApp(firebaseConfig, 'driver-provision');
  return getAuth(provApp);
}

export async function uploadFleetDocumentFile(
  uid: string,
  file: File
): Promise<{ arquivoUrl: string; storagePath: string; warning?: string }> {
  const safeName = file.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  const storagePath = `documentos/${uid}/${Date.now()}_${safeName || 'arquivo'}`;
  const storageRef = ref(storage, storagePath);

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('Tempo limite ao enviar arquivo ao Storage.')), 9000);
  });

  try {
    const uploadTask = (async () => {
      await uploadBytes(storageRef, file, {
        contentType: file.type || 'application/octet-stream',
      });
      const arquivoUrl = await getDownloadURL(storageRef);
      return { arquivoUrl, storagePath };
    })();

    return await Promise.race([uploadTask, timeoutPromise]);
  } catch (err) {
    return {
      arquivoUrl: '',
      storagePath: '',
      warning:
        err instanceof Error
          ? err.message
          : 'Arquivo salvo nos registros sem cópia no Storage.',
    };
  }
}

export async function deleteFleetDocumentFile(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Non-fatal if Storage object does not exist or rules block deletion
  }
}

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

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase Firestore.');
    }
  }
}

export function extractFriendlyErrorMessage(
  err: unknown,
  fallback = 'Ocorreu um erro ao processar a solicitação.'
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error) {
        const lower = parsed.error.toLowerCase();
        if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
          return 'Permissão insuficiente no banco de dados. Verifique sua sessão e tente novamente.';
        }
        if (lower.includes('network') || lower.includes('offline')) {
          return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
        }
        return parsed.error;
      }
    } catch {
      // fall through
    }
  }

  return raw;
}
