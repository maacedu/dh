import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  getProvisioningAuth,
  handleFirestoreError,
  OperationType,
  uploadFleetDocumentFile,
} from './firebase';
import { computeMotoristaPendingFields, isValidBrazilianCpf } from './compliance';
import type {
  DiaTrabalhado,
  Frete,
  Motorista,
  MotoristaAcesso,
  MotoristaConvite,
  MotoristaExtrato,
  MotoristaFinanca,
  MotoristaLoginRota,
  MotoristaRecuperacao,
  MotoristaSolicitacao,
  PortalConfig,
  TipoFinancaMotorista,
  TipoVeiculo,
  TurnoTrabalho,
  Veiculo,
} from '../types/fleet';

function clip(val: string | undefined | null, max: number): string {
  return (val || '').trim().slice(0, max);
}

function clampMoney(val: number | undefined | null): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, 100000000);
}

function clampKm(val: number | undefined | null): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, 100000);
}

function normalizeTipoVeiculo(val: unknown): TipoVeiculo {
  return val === 'Van' || val === 'HR' || val === 'VUC' || val === 'Médio' ? val : '';
}

function normalizeTurno(val: unknown): '' | TurnoTrabalho {
  return val === 'dia_completo' || val === 'meia_diaria' || val === 'extra' ? val : '';
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeBrazilianPhoneDigits(raw: string | undefined | null): string {
  let digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 15);
}

export function formatBrazilianPhone(raw: string | undefined | null): string {
  const d = normalizeBrazilianPhoneDigits(raw);
  if (d.length === 11) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return (raw || '').trim();
}

export function maskBrazilianPhone(raw: string | undefined | null): string {
  const d = normalizeBrazilianPhoneDigits(raw);
  if (d.length >= 10) {
    return `(${d.slice(0, 2)}) ${'*'.repeat(Math.max(4, d.length - 6))}-${d.slice(-4)}`;
  }
  return 'celular cadastrado';
}

export function formatCpfDisplay(raw: string | undefined | null): string {
  const d = (raw || '').replace(/\D/g, '');
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  return (raw || '').trim();
}

export function buildPhoneAuthEmail(phoneDigits: string, suffix?: string): string {
  const clean = normalizeBrazilianPhoneDigits(phoneDigits);
  if (!clean) return '';
  return `tel.${clean}${suffix ? `.${suffix}` : ''}@elnathantransportes.com.br`;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-based hex if crypto.subtle unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < data.length; i += 1) {
    h1 = Math.imul(h1 ^ data[i], 0x01000193);
    h2 = Math.imul(h2 ^ data[i], 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`.repeat(4);
}

export async function computeInviteHash(cpfRaw: string, phoneRaw: string): Promise<string> {
  const cpfDigits = (cpfRaw || '').replace(/\D/g, '');
  const phoneDigits = normalizeBrazilianPhoneDigits(phoneRaw);
  if (cpfDigits.length < 6 || phoneDigits.length < 8) return '';
  return sha256Hex(`elnathan-invite|${cpfDigits}|${phoneDigits}`);
}

export async function computePhoneHash(phoneRaw: string): Promise<string> {
  const phoneDigits = normalizeBrazilianPhoneDigits(phoneRaw);
  if (phoneDigits.length < 8) return '';
  return sha256Hex(`phone|${phoneDigits}`);
}

export function normalizeDriverLogin(rawLogin: string): {
  portalLogin: string;
  authEmail: string;
  isPhone: boolean;
  phoneDigits: string;
} {
  const trimmed = rawLogin.trim().toLowerCase();
  if (!trimmed) {
    return { portalLogin: '', authEmail: '', isPhone: false, phoneDigits: '' };
  }
  if (trimmed.includes('@')) {
    const cleanEmail = trimmed.slice(0, 120);
    return { portalLogin: cleanEmail, authEmail: cleanEmail, isPhone: false, phoneDigits: '' };
  }

  const rawDigits = trimmed.replace(/\D/g, '');
  const phoneDigits = normalizeBrazilianPhoneDigits(trimmed);
  const hasPhonePunctuation = /[()\s+]/.test(trimmed);
  const looksLikeBrMobile = phoneDigits.length === 11 && phoneDigits[2] === '9';
  const looksLikeLandline = phoneDigits.length === 10 && /^[\d().\-\s+]+$/.test(trimmed);

  if (
    /^[\d().\-\s+]+$/.test(trimmed) &&
    (hasPhonePunctuation || looksLikeBrMobile || looksLikeLandline || phoneDigits.length === 10)
  ) {
    return {
      portalLogin: phoneDigits,
      authEmail: buildPhoneAuthEmail(phoneDigits),
      isPhone: true,
      phoneDigits,
    };
  }

  if (rawDigits.length === 11 && /^[\d.\-\s/]+$/.test(trimmed)) {
    return {
      portalLogin: rawDigits,
      authEmail: `drv.${rawDigits}@elnathantransportes.com.br`,
      isPhone: false,
      phoneDigits: rawDigits,
    };
  }

  const slug = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]/g, '');
  return {
    portalLogin: slug.slice(0, 120),
    authEmail: slug ? `drv.${slug.slice(0, 110)}@elnathantransportes.com.br` : '',
    isPhone: false,
    phoneDigits: '',
  };
}

export async function computeLoginRouteHash(portalLogin: string): Promise<string> {
  const clean = portalLogin.trim().toLowerCase();
  if (!clean) return '';
  return sha256Hex(`login|${clean}`);
}

export async function resolveDriverAuthCandidates(rawLogin: string): Promise<string[]> {
  const trimmed = rawLogin.trim().toLowerCase();
  if (!trimmed) return [];
  if (trimmed.includes('@')) return [trimmed.slice(0, 160)];

  const candidates: string[] = [];
  const phoneDigits = normalizeBrazilianPhoneDigits(trimmed);

  if (/^[\d().\-\s+]+$/.test(trimmed) && phoneDigits.length >= 10) {
    const phoneHash = await computePhoneHash(phoneDigits);
    if (phoneHash) {
      try {
        const snap = await getDoc(doc(db, 'motorista_rotas_login', phoneHash));
        if (snap.exists()) {
          const data = snap.data() as MotoristaLoginRota;
          if (data.authEmail) candidates.push(data.authEmail);
        }
      } catch {
        // fallback to deterministic candidates
      }
    }
    const phoneEmail = buildPhoneAuthEmail(phoneDigits);
    if (phoneEmail) candidates.push(phoneEmail);
    const rawDigits = trimmed.replace(/\D/g, '');
    if (rawDigits.length === 11) {
      candidates.push(`drv.${rawDigits}@elnathantransportes.com.br`);
    }
  }

  const normalized = normalizeDriverLogin(rawLogin);
  if (normalized.portalLogin) {
    const loginHash = await computeLoginRouteHash(normalized.portalLogin);
    if (loginHash) {
      try {
        const snap = await getDoc(doc(db, 'motorista_rotas_login', loginHash));
        if (snap.exists()) {
          const data = snap.data() as MotoristaLoginRota;
          if (data.authEmail) candidates.push(data.authEmail);
        }
      } catch {
        // fallback to deterministic candidates
      }
    }
  }
  if (normalized.authEmail) candidates.push(normalized.authEmail);

  return Array.from(new Set(candidates.filter(Boolean)));
}

export function suggestDriverLogin(m: Motorista): string {
  const phoneDigits = normalizeBrazilianPhoneDigits(m.telefone);
  if (phoneDigits.length >= 10) return formatBrazilianPhone(phoneDigits);
  const cpfDigits = (m.cpf || '').replace(/\D/g, '');
  if (cpfDigits.length >= 6) return cpfDigits;
  const nameSlug = (m.nomeCompleto || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9.]/g, '')
    .slice(0, 32);
  return nameSlug || `mot${m.id.slice(0, 6)}`;
}

export function generateEasyDriverPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function buildWhatsappCredentialsUrl(params: {
  telefoneRaw: string;
  motoristaNome: string;
  loginLabel: string;
  senha: string;
  appUrl?: string;
}): string {
  const digits = normalizeBrazilianPhoneDigits(params.telefoneRaw);
  if (digits.length < 10) return '';
  const portalUrl =
    params.appUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const lines = [
    `Olá ${params.motoristaNome}! Segue seu acesso atualizado ao *Portal do Motorista — El Nathan Transportes*:`,
    '',
    `Login (Telefone): ${formatBrazilianPhone(digits) || params.loginLabel}`,
    `Nova senha: *${params.senha}*`,
    portalUrl ? `Link do portal: ${portalUrl}` : '',
  ].filter(Boolean);
  return `https://wa.me/55${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export async function syncPortalConfig(
  ownerUid: string,
  whatsappCentral = ''
): Promise<void> {
  if (!ownerUid) return;
  const refDoc = doc(db, 'portal_config', 'elnathan');
  const nextWhatsapp = clip(whatsappCentral, 40);
  try {
    const existing = await getDoc(refDoc);
    if (existing.exists()) {
      const data = existing.data() as Partial<PortalConfig>;
      if (
        data.ownerUid === ownerUid &&
        data.empresaNome === 'El Nathan Transportes' &&
        (data.whatsappCentral || '') === nextWhatsapp
      ) {
        return;
      }
    }
    await setDoc(refDoc, {
      ownerUid,
      empresaNome: 'El Nathan Transportes',
      whatsappCentral: nextWhatsapp,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal background sync
  }
}

export async function fetchPortalConfig(): Promise<PortalConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'portal_config', 'elnathan'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as PortalConfig;
  } catch {
    return null;
  }
}

export async function upsertMotoristaConvite(
  ownerUid: string,
  motorista: Pick<Motorista, 'id' | 'nomeCompleto' | 'cpf' | 'telefone'>,
  options?: { ativo?: boolean; claimedByUid?: string }
): Promise<string> {
  const inviteHash = await computeInviteHash(motorista.cpf, motorista.telefone);
  const phoneDigits = normalizeBrazilianPhoneDigits(motorista.telefone);
  if (!inviteHash || !motorista.id || phoneDigits.length < 8) return '';

  const refDoc = doc(db, 'motorista_convites', inviteHash);
  try {
    const existing = await getDoc(refDoc);
    if (existing.exists()) {
      const prev = existing.data() as MotoristaConvite;
      const claimedByUid = options?.claimedByUid || prev.claimedByUid || '';
      await updateDoc(refDoc, {
        motoristaNome: clip(motorista.nomeCompleto, 200) || 'Motorista',
        telefoneDigits: phoneDigits,
        telefoneMascarado: maskBrazilianPhone(phoneDigits),
        ativo: options?.ativo ?? prev.ativo ?? true,
        claimed: Boolean(claimedByUid),
        claimedByUid: clip(claimedByUid, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      const claimedByUid = options?.claimedByUid || '';
      await setDoc(refDoc, {
        ownerUid,
        motoristaId: motorista.id,
        motoristaNome: clip(motorista.nomeCompleto, 200) || 'Motorista',
        telefoneDigits: phoneDigits,
        telefoneMascarado: maskBrazilianPhone(phoneDigits),
        ativo: options?.ativo ?? true,
        claimed: Boolean(claimedByUid),
        claimedByUid: clip(claimedByUid, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return inviteHash;
  } catch {
    return '';
  }
}

export async function upsertPhoneLoginRoute(params: {
  phoneRaw: string;
  ownerUid: string;
  motoristaId: string;
  driverUid: string;
  authEmail: string;
  hasRealEmail: boolean;
}): Promise<string> {
  const phoneHash = await computePhoneHash(params.phoneRaw);
  if (!phoneHash || !params.authEmail) return '';

  const refDoc = doc(db, 'motorista_rotas_login', phoneHash);
  try {
    const existing = await getDoc(refDoc);
    if (existing.exists()) {
      await updateDoc(refDoc, {
        ownerUid: clip(params.ownerUid, 128),
        motoristaId: clip(params.motoristaId, 128),
        driverUid: clip(params.driverUid, 128),
        authEmail: clip(params.authEmail, 160),
        hasRealEmail: Boolean(params.hasRealEmail),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ownerUid: clip(params.ownerUid, 128),
        motoristaId: clip(params.motoristaId, 128),
        driverUid: clip(params.driverUid, 128),
        authEmail: clip(params.authEmail, 160),
        hasRealEmail: Boolean(params.hasRealEmail),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return phoneHash;
  } catch {
    return '';
  }
}

export async function syncAllMotoristaConvites(
  ownerUid: string,
  motoristas: Motorista[],
  acessos: MotoristaAcesso[]
): Promise<number> {
  const accessMap = new Map(acessos.map((a) => [a.motoristaId, a]));
  const tasks = motoristas
    .filter((m) => m.cpf && normalizeBrazilianPhoneDigits(m.telefone).length >= 8)
    .map((m) => async () => {
      const acc = accessMap.get(m.id);
      await upsertMotoristaConvite(ownerUid, m, {
        ativo: acc ? acc.ativo : true,
        claimedByUid: acc?.driverUid || '',
      });
      if (acc) {
        const phoneToRoute = acc.telefoneContato || m.telefone || (acc.portalLogin.length >= 10 ? acc.portalLogin : '');
        if (normalizeBrazilianPhoneDigits(phoneToRoute).length >= 10) {
          const isReal =
            Boolean(acc.recoveryEmail) &&
            acc.authEmail.toLowerCase() === acc.recoveryEmail?.toLowerCase();
          await upsertPhoneLoginRoute({
            phoneRaw: phoneToRoute,
            ownerUid,
            motoristaId: m.id,
            driverUid: acc.driverUid,
            authEmail: acc.authEmail,
            hasRealEmail: isReal,
          });
        }
      }
    });

  const CHUNK = 10;
  for (let i = 0; i < tasks.length; i += CHUNK) {
    await Promise.all(tasks.slice(i, i + CHUNK).map((fn) => fn()));
  }
  return tasks.length;
}

export async function provisionDriverAccount(params: {
  ownerUid: string;
  motorista: Motorista;
  loginInput: string;
  newPassword?: string;
  currentPassword?: string;
  ativo: boolean;
  recoveryEmail?: string;
  existingAccess?: MotoristaAcesso | null;
}): Promise<MotoristaAcesso> {
  const {
    ownerUid,
    motorista,
    loginInput,
    newPassword,
    currentPassword,
    ativo,
    recoveryEmail,
    existingAccess,
  } = params;
  const { portalLogin, authEmail, isPhone, phoneDigits } = normalizeDriverLogin(loginInput);

  if (!portalLogin || !authEmail) {
    throw new Error('Informe um login válido (telefone com DDD, CPF ou usuário) para o motorista.');
  }

  let resolvedDriverUid = existingAccess?.driverUid || '';
  let resolvedAuthEmail = existingAccess?.authEmail || authEmail;
  const loginChanged = Boolean(existingAccess) && existingAccess?.portalLogin !== portalLogin;
  const hasNewPassword = Boolean(newPassword && newPassword.trim().length > 0);

  if (!existingAccess || loginChanged || hasNewPassword) {
    const cleanPass = (newPassword || '').trim();
    if (cleanPass.length < 6) {
      throw new Error('A senha do motorista deve ter no mínimo 6 caracteres.');
    }

    const baseTargetEmail = loginChanged
      ? authEmail
      : existingAccess?.authEmail || authEmail;
    resolvedAuthEmail = baseTargetEmail;

    const provAuth = getProvisioningAuth();
    try {
      try {
        const cred = await createUserWithEmailAndPassword(provAuth, baseTargetEmail, cleanPass);
        resolvedDriverUid = cred.user.uid;
      } catch (createErr) {
        const code = (createErr as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          throw new Error('PROVIDER_DISABLED');
        }
        if (code === 'auth/email-already-in-use') {
          try {
            const signInSame = await signInWithEmailAndPassword(
              provAuth,
              baseTargetEmail,
              cleanPass
            );
            resolvedDriverUid = signInSame.user.uid;
          } catch {
            if (currentPassword && currentPassword.trim().length >= 6) {
              try {
                const signInOld = await signInWithEmailAndPassword(
                  provAuth,
                  baseTargetEmail,
                  currentPassword.trim()
                );
                await updatePassword(signInOld.user, cleanPass);
                resolvedDriverUid = signInOld.user.uid;
              } catch {
                throw new Error(
                  'Senha anterior incorreta para atualizar este login. Confira a senha atual ou deixe em branco para redefinir automaticamente.'
                );
              }
            } else if (
              isPhone ||
              phoneDigits.length >= 10 ||
              baseTargetEmail.endsWith('@elnathantransportes.com.br') ||
              normalizeBrazilianPhoneDigits(motorista.telefone).length >= 10
            ) {
              const suffix = `r${Date.now().toString(36)}`;
              const fallbackPhone =
                phoneDigits.length >= 10
                  ? phoneDigits
                  : normalizeBrazilianPhoneDigits(motorista.telefone);
              const rotatedEmail =
                isPhone || fallbackPhone.length >= 10
                  ? buildPhoneAuthEmail(fallbackPhone, suffix)
                  : `drv.${portalLogin}.${suffix}@elnathantransportes.com.br`;
              const rotatedCred = await createUserWithEmailAndPassword(
                provAuth,
                rotatedEmail,
                cleanPass
              );
              resolvedDriverUid = rotatedCred.user.uid;
              resolvedAuthEmail = rotatedEmail;
            } else {
              throw new Error(
                'Este e-mail já está em uso com outra senha. Use o celular com DDD como login ou informe a senha atual.'
              );
            }
          }
        } else {
          throw createErr;
        }
      }
    } finally {
      try {
        await signOut(provAuth);
      } catch {
        // ignore cleanup error
      }
    }
  }

  if (!resolvedDriverUid) {
    throw new Error('Não foi possível obter a identificação de acesso do motorista.');
  }

  const resolvedPhone = isPhone
    ? formatBrazilianPhone(phoneDigits)
    : formatBrazilianPhone(motorista.telefone);
  const cleanRecoveryEmail = clip(recoveryEmail ?? existingAccess?.recoveryEmail, 160).toLowerCase();
  const path = `motorista_acessos/${motorista.id}`;
  const docPayload = {
    ownerUid,
    motoristaId: motorista.id,
    driverUid: resolvedDriverUid,
    motoristaNome: clip(motorista.nomeCompleto, 200) || 'Motorista',
    portalLogin: clip(portalLogin, 120),
    authEmail: clip(resolvedAuthEmail, 160),
    ativo,
    telefoneContato: clip(resolvedPhone, 40),
    recoveryEmail: cleanRecoveryEmail,
  };

  try {
    if (existingAccess) {
      await updateDoc(doc(db, 'motorista_acessos', motorista.id), {
        driverUid: docPayload.driverUid,
        motoristaNome: docPayload.motoristaNome,
        portalLogin: docPayload.portalLogin,
        authEmail: docPayload.authEmail,
        ativo: docPayload.ativo,
        telefoneContato: docPayload.telefoneContato,
        recoveryEmail: docPayload.recoveryEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'motorista_acessos', motorista.id), {
        ...docPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const isRealEmailAuth =
      Boolean(cleanRecoveryEmail) && docPayload.authEmail.toLowerCase() === cleanRecoveryEmail;
    const routePhone = isPhone ? phoneDigits : normalizeBrazilianPhoneDigits(motorista.telefone);
    if (routePhone.length >= 10) {
      await upsertPhoneLoginRoute({
        phoneRaw: routePhone,
        ownerUid,
        motoristaId: motorista.id,
        driverUid: resolvedDriverUid,
        authEmail: docPayload.authEmail,
        hasRealEmail: isRealEmailAuth,
      });
    }
    if (!isPhone && portalLogin) {
      const loginHash = await computeLoginRouteHash(portalLogin);
      if (loginHash) {
        try {
          const refRoute = doc(db, 'motorista_rotas_login', loginHash);
          const snapRoute = await getDoc(refRoute);
          const routeFields = {
            ownerUid: clip(ownerUid, 128),
            motoristaId: clip(motorista.id, 128),
            driverUid: clip(resolvedDriverUid, 128),
            authEmail: clip(docPayload.authEmail, 160),
            hasRealEmail: isRealEmailAuth,
            updatedAt: serverTimestamp(),
          };
          if (snapRoute.exists()) {
            await updateDoc(refRoute, routeFields);
          } else {
            await setDoc(refRoute, {
              ...routeFields,
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // non-fatal custom login route sync
        }
      }
    }
    await upsertMotoristaConvite(ownerUid, motorista, {
      ativo,
      claimedByUid: resolvedDriverUid,
    });

    return {
      id: motorista.id,
      ...docPayload,
    };
  } catch (error) {
    handleFirestoreError(error, existingAccess ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function selfRegisterDriverPortal(params: {
  nomeCompleto: string;
  cpf: string;
  telefone: string;
  recoveryEmail?: string;
  placa?: string;
  tipoVeiculo?: TipoVeiculo;
  cnh?: string;
  chavePix?: string;
  bancoNome?: string;
  pixTitular?: string;
  cep?: string;
  endereco?: string;
  cidadeUf?: string;
  contatoEmergenciaNome?: string;
  contatoEmergenciaTelefone?: string;
  cnhFile?: File | null;
  crlvFile?: File | null;
  password: string;
}): Promise<
  | { status: 'ativado'; access: MotoristaAcesso }
  | { status: 'pendente_aprovacao'; solicitacao: MotoristaSolicitacao }
> {
  const nome = clip(params.nomeCompleto, 200);
  const cpfDigits = (params.cpf || '').replace(/\D/g, '');
  const phoneDigits = normalizeBrazilianPhoneDigits(params.telefone);
  const cleanPassword = (params.password || '').trim();
  const cleanEmail = clip(params.recoveryEmail, 160).toLowerCase();

  if (nome.length < 3) {
    throw new Error('Informe seu nome completo.');
  }
  if (!isValidBrazilianCpf(cpfDigits)) {
    throw new Error('CPF inválido. Confira os 11 dígitos digitados.');
  }
  if (phoneDigits.length < 10) {
    throw new Error('Informe seu celular com DDD (ex.: (11) 99999-8888).');
  }
  if (cleanPassword.length < 6) {
    throw new Error('Crie uma senha com pelo menos 6 caracteres.');
  }
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('O e-mail informado para recuperação não parece válido.');
  }

  const MAX_DOC_BYTES = 8 * 1024 * 1024;
  if (params.cnhFile && params.cnhFile.size > MAX_DOC_BYTES) {
    throw new Error('O arquivo da CNH deve ter no máximo 8 MB.');
  }
  if (params.crlvFile && params.crlvFile.size > MAX_DOC_BYTES) {
    throw new Error('O arquivo do CRLV deve ter no máximo 8 MB.');
  }

  const inviteHash = await computeInviteHash(cpfDigits, phoneDigits);
  const phoneHash = await computePhoneHash(phoneDigits);
  const formattedPhone = formatBrazilianPhone(phoneDigits);

  let inviteSnap = null;
  if (inviteHash) {
    try {
      const snap = await getDoc(doc(db, 'motorista_convites', inviteHash));
      if (snap.exists()) inviteSnap = snap;
    } catch {
      // ignore if absent
    }
  }

  let portalOwnerUid = '';
  if (inviteSnap) {
    const conv = inviteSnap.data() as MotoristaConvite;
    if (!conv.ativo) {
      throw new Error(
        'Seu cadastro está bloqueado no momento. Entre em contato com a El Nathan Transportes.'
      );
    }
    if (conv.claimed && conv.claimedByUid) {
      throw new Error(
        'Este CPF e celular já possuem acesso cadastrado. Volte para "Entrar" ou clique em "Esqueci minha senha".'
      );
    }
    portalOwnerUid = conv.ownerUid;
  } else {
    const cfg = await fetchPortalConfig();
    if (!cfg?.ownerUid) {
      throw new Error(
        'Não foi possível localizar o vínculo da transportadora. Peça à El Nathan para abrir o painel administrativo uma vez.'
      );
    }
    portalOwnerUid = cfg.ownerUid;
  }

  const authEmail = cleanEmail || buildPhoneAuthEmail(phoneDigits);
  const cred = await createUserWithEmailAndPassword(auth, authEmail, cleanPassword);
  const driverUid = cred.user.uid;

  if (inviteSnap) {
    const conv = inviteSnap.data() as MotoristaConvite;
    const acessoRef = doc(db, 'motorista_acessos', conv.motoristaId);
    let existingAcesso = false;
    try {
      const cur = await getDoc(acessoRef);
      if (cur.exists()) {
        existingAcesso = true;
      }
    } catch {
      // ignore permission error on get if unlinked
    }

    const acessoPayload: Omit<MotoristaAcesso, 'id' | 'createdAt' | 'updatedAt'> = {
      ownerUid: conv.ownerUid,
      motoristaId: conv.motoristaId,
      driverUid,
      motoristaNome: conv.motoristaNome || nome,
      portalLogin: phoneDigits,
      authEmail,
      ativo: true,
      telefoneContato: formattedPhone,
      recoveryEmail: cleanEmail,
      inviteHash,
      selfRegistered: true,
    };

    try {
      if (existingAcesso) {
        await updateDoc(acessoRef, {
          driverUid,
          portalLogin: phoneDigits,
          authEmail,
          ativo: true,
          telefoneContato: formattedPhone,
          recoveryEmail: cleanEmail,
          inviteHash,
          selfRegistered: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(acessoRef, {
          ...acessoPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'motorista_convites', inviteHash), {
        claimed: true,
        claimedByUid: driverUid,
        updatedAt: serverTimestamp(),
      });

      await upsertPhoneLoginRoute({
        phoneRaw: phoneDigits,
        ownerUid: conv.ownerUid,
        motoristaId: conv.motoristaId,
        driverUid,
        authEmail,
        hasRealEmail: Boolean(cleanEmail),
      });

      return {
        status: 'ativado',
        access: { id: conv.motoristaId, ...acessoPayload },
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `motorista_acessos/${conv.motoristaId}`);
    }
  }

  let cnhArquivoUrl = '';
  let cnhStoragePath = '';
  let crlvArquivoUrl = '';
  let crlvStoragePath = '';

  if (params.cnhFile) {
    const up = await uploadFleetDocumentFile(driverUid, params.cnhFile);
    cnhArquivoUrl = clip(up.arquivoUrl, 1200);
    cnhStoragePath = clip(up.storagePath, 300);
  }
  if (params.crlvFile) {
    const up = await uploadFleetDocumentFile(driverUid, params.crlvFile);
    crlvArquivoUrl = clip(up.arquivoUrl, 1200);
    crlvStoragePath = clip(up.storagePath, 300);
  }

  // Case B: Driver not yet in transportadora table -> create pending solicitation
  const solId = generateId('sol');
  const solPayload: Omit<MotoristaSolicitacao, 'id' | 'createdAt' | 'updatedAt'> = {
    ownerUid: portalOwnerUid,
    driverUid,
    nomeCompleto: nome,
    cpf: formatCpfDisplay(cpfDigits),
    telefone: formattedPhone,
    telefoneDigits: phoneDigits,
    placa: clip(params.placa, 16).toUpperCase(),
    tipoVeiculo: normalizeTipoVeiculo(params.tipoVeiculo),
    cnh: clip(params.cnh, 30),
    chavePix: clip(params.chavePix, 140),
    bancoNome: clip(params.bancoNome, 80),
    pixTitular: clip(params.pixTitular, 140),
    cep: clip(params.cep, 16),
    endereco: clip(params.endereco, 220),
    cidadeUf: clip(params.cidadeUf, 80),
    contatoEmergenciaNome: clip(params.contatoEmergenciaNome, 120),
    contatoEmergenciaTelefone: clip(params.contatoEmergenciaTelefone, 40),
    ...(cnhArquivoUrl ? { cnhArquivoUrl, cnhStoragePath } : {}),
    ...(crlvArquivoUrl ? { crlvArquivoUrl, crlvStoragePath } : {}),
    recoveryEmail: cleanEmail,
    authEmail,
    status: 'pendente',
    motoristaId: '',
    observacoes: 'Autocadastro completo enviado pelo Portal do Motorista.',
  };

  try {
    await setDoc(doc(db, 'motorista_solicitacoes', solId), {
      ...solPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (phoneHash) {
      await upsertPhoneLoginRoute({
        phoneRaw: phoneDigits,
        ownerUid: portalOwnerUid,
        motoristaId: '',
        driverUid,
        authEmail,
        hasRealEmail: Boolean(cleanEmail),
      });
    }
    return {
      status: 'pendente_aprovacao',
      solicitacao: { id: solId, ...solPayload },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `motorista_solicitacoes/${solId}`);
  }
}

export async function requestDriverPasswordRecovery(params: {
  telefoneRaw: string;
  cpfRaw: string;
}): Promise<
  | { mode: 'email_sent'; emailMasked: string; motoristaNome: string }
  | { mode: 'phone_requested'; telefoneMascarado: string; motoristaNome: string }
> {
  const phoneDigits = normalizeBrazilianPhoneDigits(params.telefoneRaw);
  const cpfDigits = (params.cpfRaw || '').replace(/\D/g, '');

  if (phoneDigits.length < 10) {
    throw new Error('Informe o celular cadastrado com DDD.');
  }
  if (cpfDigits.length < 11) {
    throw new Error('Informe os 11 dígitos do seu CPF para confirmar sua identidade.');
  }

  const inviteHash = await computeInviteHash(cpfDigits, phoneDigits);
  const phoneHash = await computePhoneHash(phoneDigits);
  if (!inviteHash || !phoneHash) {
    throw new Error('Telefone ou CPF inválido.');
  }

  const inviteSnap = await getDoc(doc(db, 'motorista_convites', inviteHash));
  if (!inviteSnap.exists()) {
    throw new Error(
      'Não encontramos esse celular + CPF juntos no cadastro da El Nathan Transportes. Confira os dados ou procure a central.'
    );
  }
  const conv = inviteSnap.data() as MotoristaConvite;
  if (!conv.ativo) {
    throw new Error(
      'Seu acesso está bloqueado no momento. Entre em contato com a El Nathan Transportes.'
    );
  }

  let routeData: MotoristaLoginRota | null = null;
  try {
    const routeSnap = await getDoc(doc(db, 'motorista_rotas_login', phoneHash));
    if (routeSnap.exists()) routeData = routeSnap.data() as MotoristaLoginRota;
  } catch {
    // fallback to phone recovery request
  }

  if (
    routeData?.hasRealEmail &&
    routeData.authEmail &&
    !routeData.authEmail.endsWith('@elnathantransportes.com.br')
  ) {
    await sendPasswordResetEmail(auth, routeData.authEmail);
    const [localPart, domain] = routeData.authEmail.split('@');
    const maskedEmail = `${localPart.slice(0, 2)}***@${domain}`;
    return {
      mode: 'email_sent',
      emailMasked: maskedEmail,
      motoristaNome: conv.motoristaNome,
    };
  }

  const recId = generateId('rec');
  const path = `motorista_recuperacoes/${recId}`;
  try {
    await setDoc(doc(db, 'motorista_recuperacoes', recId), {
      ownerUid: conv.ownerUid,
      motoristaId: conv.motoristaId,
      motoristaNome: conv.motoristaNome,
      telefone: formatBrazilianPhone(phoneDigits),
      telefoneDigits: phoneDigits,
      phoneHash,
      inviteHash,
      hasRealEmail: false,
      status: 'pendente',
      canal: 'whatsapp',
      observacoes: 'Motorista solicitou nova senha para envio no celular cadastrado.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      mode: 'phone_requested',
      telefoneMascarado: conv.telefoneMascarado || maskBrazilianPhone(phoneDigits),
      motoristaNome: conv.motoristaNome,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function resolveDriverPasswordRecovery(params: {
  ownerUid: string;
  recuperacao: MotoristaRecuperacao;
  newPin: string;
  diasTrabalhados: DiaTrabalhado[];
  fretes: Frete[];
  veiculos: Veiculo[];
  sessionToken?: string;
}): Promise<{
  newDriverUid: string;
  whatsappUrl: string;
  mensagem: string;
  sentAutomatically: boolean;
  provider: string;
}> {
  const { ownerUid, recuperacao, newPin, diasTrabalhados, fretes, veiculos, sessionToken } =
    params;
  const cleanPin = newPin.trim();
  if (cleanPin.length < 6) {
    throw new Error('A nova senha deve ter no mínimo 6 caracteres.');
  }

  const suffix = `r${Date.now().toString(36)}`;
  const newAuthEmail = buildPhoneAuthEmail(recuperacao.telefoneDigits, suffix);
  const provAuth = getProvisioningAuth();
  let newDriverUid = '';

  try {
    const cred = await createUserWithEmailAndPassword(provAuth, newAuthEmail, cleanPin);
    newDriverUid = cred.user.uid;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      throw new Error('PROVIDER_DISABLED');
    }
    throw err;
  } finally {
    try {
      await signOut(provAuth);
    } catch {
      // ignore cleanup
    }
  }

  const acessoRef = doc(db, 'motorista_acessos', recuperacao.motoristaId);
  const existingSnap = await getDoc(acessoRef);
  if (existingSnap.exists()) {
    await updateDoc(acessoRef, {
      driverUid: newDriverUid,
      portalLogin: recuperacao.telefoneDigits,
      authEmail: newAuthEmail,
      ativo: true,
      telefoneContato: recuperacao.telefone,
      recoveryEmail: '',
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(acessoRef, {
      ownerUid,
      motoristaId: recuperacao.motoristaId,
      driverUid: newDriverUid,
      motoristaNome: recuperacao.motoristaNome,
      portalLogin: recuperacao.telefoneDigits,
      authEmail: newAuthEmail,
      ativo: true,
      telefoneContato: recuperacao.telefone,
      recoveryEmail: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await upsertPhoneLoginRoute({
    phoneRaw: recuperacao.telefoneDigits,
    ownerUid,
    motoristaId: recuperacao.motoristaId,
    driverUid: newDriverUid,
    authEmail: newAuthEmail,
    hasRealEmail: false,
  });

  await syncMotoristaExtratosForDriver({
    ownerUid,
    motoristaId: recuperacao.motoristaId,
    driverUid: newDriverUid,
    diasTrabalhados,
    fretes,
    veiculos,
  });

  await updateDoc(doc(db, 'motorista_recuperacoes', recuperacao.id), {
    status: 'atendida',
    observacoes: `Nova senha gerada e conta reativada em ${new Date().toLocaleString('pt-BR')}.`,
    updatedAt: serverTimestamp(),
  });

  const portalUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const mensagem = [
    `Olá ${recuperacao.motoristaNome}! Sua nova senha do Portal do Motorista — El Nathan Transportes:`,
    `Login (Celular): ${formatBrazilianPhone(recuperacao.telefoneDigits)}`,
    `Nova senha: ${cleanPin}`,
    portalUrl ? `Acesse em: ${portalUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let sentAutomatically = false;
  let provider = 'whatsapp_link';
  try {
    const resp = await fetch('/api/driver-portal/send-recovery', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sessionToken ? { 'X-Session-Token': sessionToken } : {}),
      },
      body: JSON.stringify({
        telefoneDigits: recuperacao.telefoneDigits,
        motoristaNome: recuperacao.motoristaNome,
        mensagem,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        sentAutomatically?: boolean;
        provider?: string;
      };
      sentAutomatically = Boolean(data.sentAutomatically);
      provider = data.provider || 'whatsapp_link';
    }
  } catch {
    // non-fatal
  }

  return {
    newDriverUid,
    whatsappUrl: buildWhatsappCredentialsUrl({
      telefoneRaw: recuperacao.telefoneDigits,
      motoristaNome: recuperacao.motoristaNome,
      loginLabel: recuperacao.telefone,
      senha: cleanPin,
    }),
    mensagem,
    sentAutomatically,
    provider,
  };
}

export async function dismissDriverPasswordRecovery(recId: string): Promise<void> {
  const path = `motorista_recuperacoes/${recId}`;
  try {
    await updateDoc(doc(db, 'motorista_recuperacoes', recId), {
      status: 'cancelada',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function approveMotoristaSolicitacao(params: {
  ownerUid: string;
  solicitacao: MotoristaSolicitacao;
}): Promise<string> {
  const { ownerUid, solicitacao } = params;
  const newMotId = generateId('mot');
  const nowIso = new Date().toISOString().slice(0, 19) + 'Z';
  const motoristaDraft = {
    nomeCompleto: clip(solicitacao.nomeCompleto, 200),
    cpf: clip(solicitacao.cpf, 20),
    cnh: clip(solicitacao.cnh, 30),
    telefone: clip(solicitacao.telefone, 40),
  };
  const camposPendentes = computeMotoristaPendingFields(motoristaDraft).slice(0, 15);

  try {
    await setDoc(doc(db, 'motoristas', newMotId), {
      ownerUid,
      nomeCompleto: motoristaDraft.nomeCompleto,
      cpf: motoristaDraft.cpf,
      cnh: motoristaDraft.cnh,
      categoriaCnh: '',
      validadeCnh: '',
      telefone: motoristaDraft.telefone,
      placa: clip(solicitacao.placa, 16).toUpperCase(),
      tipoVeiculo: normalizeTipoVeiculo(solicitacao.tipoVeiculo),
      proprietarioId: '',
      situacaoCadastral: 'em_analise',
      camposPendentes,
      observacoes: `Cadastro via Portal do Motorista.${
        solicitacao.tipoVeiculo ? ` Veículo informado: ${solicitacao.tipoVeiculo}.` : ''
      }`,
      rotaPadrao: '',
      kmPadrao: 0,
      valorDiariaPadrao: 0,
      chavePix: clip(solicitacao.chavePix, 140),
      bancoNome: clip(solicitacao.bancoNome, 80),
      pixTitular: clip(solicitacao.pixTitular, 140),
      cep: clip(solicitacao.cep, 16),
      endereco: clip(solicitacao.endereco, 220),
      cidadeUf: clip(solicitacao.cidadeUf, 80),
      contatoEmergenciaNome: clip(solicitacao.contatoEmergenciaNome, 120),
      contatoEmergenciaTelefone: clip(solicitacao.contatoEmergenciaTelefone, 40),
      motivoDeclinio: '',
      statusAtualizadoEm: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (solicitacao.cnhArquivoUrl) {
      const cnhDocId = generateId('doc');
      await setDoc(doc(db, 'documentos', cnhDocId), {
        ownerUid,
        tipoDocumento: 'CNH',
        nomeArquivo: `CNH_${motoristaDraft.nomeCompleto.slice(0, 40)}.jpg`,
        mimeType: 'image/jpeg',
        entidadeTipo: 'motorista',
        entidadeId: newMotId,
        entidadeNome: motoristaDraft.nomeCompleto,
        dataValidade: '',
        statusDocumento: 'em_analise',
        camposPendentes: [],
        resumoExtracao: 'CNH enviada pelo motorista no autocadastro.',
        observacoes: '',
        arquivoUrl: clip(solicitacao.cnhArquivoUrl, 1200),
        ...(solicitacao.cnhStoragePath ? { storagePath: clip(solicitacao.cnhStoragePath, 300) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (solicitacao.crlvArquivoUrl) {
      const crlvDocId = generateId('doc');
      await setDoc(doc(db, 'documentos', crlvDocId), {
        ownerUid,
        tipoDocumento: 'CRLV',
        nomeArquivo: `CRLV_${(solicitacao.placa || motoristaDraft.nomeCompleto).slice(0, 40)}.jpg`,
        mimeType: 'image/jpeg',
        entidadeTipo: 'motorista',
        entidadeId: newMotId,
        entidadeNome: motoristaDraft.nomeCompleto,
        dataValidade: '',
        statusDocumento: 'em_analise',
        camposPendentes: [],
        resumoExtracao: 'CRLV enviado pelo motorista no autocadastro.',
        observacoes: '',
        arquivoUrl: clip(solicitacao.crlvArquivoUrl, 1200),
        ...(solicitacao.crlvStoragePath ? { storagePath: clip(solicitacao.crlvStoragePath, 300) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(db, 'motorista_acessos', newMotId), {
      ownerUid,
      motoristaId: newMotId,
      driverUid: solicitacao.driverUid,
      motoristaNome: clip(solicitacao.nomeCompleto, 200),
      portalLogin: clip(solicitacao.telefoneDigits, 120),
      authEmail: clip(solicitacao.authEmail, 160),
      ativo: true,
      telefoneContato: clip(solicitacao.telefone, 40),
      recoveryEmail: clip(solicitacao.recoveryEmail, 160),
      selfRegistered: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await upsertPhoneLoginRoute({
      phoneRaw: solicitacao.telefoneDigits,
      ownerUid,
      motoristaId: newMotId,
      driverUid: solicitacao.driverUid,
      authEmail: solicitacao.authEmail,
      hasRealEmail:
        Boolean(solicitacao.recoveryEmail) &&
        solicitacao.authEmail.toLowerCase() === solicitacao.recoveryEmail.toLowerCase(),
    });

    await upsertMotoristaConvite(
      ownerUid,
      {
        id: newMotId,
        nomeCompleto: solicitacao.nomeCompleto,
        cpf: solicitacao.cpf,
        telefone: solicitacao.telefone,
      },
      { ativo: true, claimedByUid: solicitacao.driverUid }
    );

    await updateDoc(doc(db, 'motorista_solicitacoes', solicitacao.id), {
      status: 'aprovado',
      motoristaId: newMotId,
      updatedAt: serverTimestamp(),
    });

    return newMotId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `motorista_solicitacoes/${solicitacao.id}`);
  }
}

export async function rejectMotoristaSolicitacao(solId: string): Promise<void> {
  const path = `motorista_solicitacoes/${solId}`;
  try {
    await updateDoc(doc(db, 'motorista_solicitacoes', solId), {
      status: 'recusado',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchDriverSolicitacaoByUid(
  driverUid: string
): Promise<MotoristaSolicitacao | null> {
  const path = 'motorista_solicitacoes';
  try {
    const q = query(collection(db, 'motorista_solicitacoes'), where('driverUid', '==', driverUid));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaSolicitacao);
    return docs.find((s) => s.status === 'pendente') || docs[0];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleMotoristaAcessoAtivo(
  motoristaId: string,
  ativo: boolean,
  motorista?: Pick<Motorista, 'cpf' | 'telefone'>
): Promise<void> {
  const path = `motorista_acessos/${motoristaId}`;
  try {
    await updateDoc(doc(db, 'motorista_acessos', motoristaId), {
      ativo,
      updatedAt: serverTimestamp(),
    });
    if (motorista?.cpf && motorista?.telefone) {
      const inviteHash = await computeInviteHash(motorista.cpf, motorista.telefone);
      if (inviteHash) {
        try {
          const invRef = doc(db, 'motorista_convites', inviteHash);
          const invSnap = await getDoc(invRef);
          if (invSnap.exists()) {
            await updateDoc(invRef, {
              ativo,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // non-fatal convite status sync
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMotoristaAcesso(motoristaId: string): Promise<void> {
  const path = `motorista_acessos/${motoristaId}`;
  try {
    await deleteDoc(doc(db, 'motorista_acessos', motoristaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function changeDriverSelfPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Sessão do motorista não encontrada. Faça login novamente.');
  }
  const cleanCurrent = currentPassword.trim();
  const cleanNew = newPassword.trim();
  if (!cleanCurrent) {
    throw new Error('Informe sua senha atual.');
  }
  if (cleanNew.length < 6) {
    throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
  }
  if (cleanCurrent === cleanNew) {
    throw new Error('A nova senha precisa ser diferente da senha atual.');
  }

  try {
    const credential = EmailAuthProvider.credential(currentUser.email, cleanCurrent);
    await reauthenticateWithCredential(currentUser, credential);
    await updatePassword(currentUser, cleanNew);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      throw new Error('Senha atual incorreta.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('Escolha uma senha mais forte com pelo menos 6 caracteres.');
    }
    if (code === 'auth/requires-recent-login') {
      throw new Error('Por segurança, saia e entre novamente antes de trocar a senha.');
    }
    throw new Error(err instanceof Error ? err.message : 'Não foi possível alterar a senha.');
  }
}

export async function syncMotoristaPortalReferences(
  current: Pick<Motorista, 'id' | 'ownerUid' | 'nomeCompleto' | 'cpf' | 'telefone'>,
  merged: Pick<Motorista, 'id' | 'ownerUid' | 'nomeCompleto' | 'cpf' | 'telefone'>
): Promise<void> {
  if (!current.ownerUid) return;

  try {
    const oldInviteHash = await computeInviteHash(current.cpf, current.telefone);
    const newInviteHash = await computeInviteHash(merged.cpf, merged.telefone);
    if (oldInviteHash && oldInviteHash !== newInviteHash) {
      try {
        await deleteDoc(doc(db, 'motorista_convites', oldInviteHash));
      } catch {
        // ignore if missing
      }
    }

    const oldPhoneHash = await computePhoneHash(current.telefone);
    const newPhoneHash = await computePhoneHash(merged.telefone);
    let activeFlag = true;
    let driverUid = '';

    const accessRef = doc(db, 'motorista_acessos', current.id);
    const accessSnap = await getDoc(accessRef);
    if (accessSnap.exists()) {
      const acc = accessSnap.data() as MotoristaAcesso;
      activeFlag = acc.ativo;
      driverUid = acc.driverUid || '';
      if (acc.motoristaNome !== merged.nomeCompleto) {
        await updateDoc(accessRef, {
          motoristaNome: clip(merged.nomeCompleto, 200) || 'Motorista',
          updatedAt: serverTimestamp(),
        });
      }
      if (newPhoneHash && newPhoneHash !== oldPhoneHash && acc.authEmail) {
        await upsertPhoneLoginRoute({
          phoneRaw: merged.telefone,
          ownerUid: current.ownerUid,
          motoristaId: current.id,
          driverUid,
          authEmail: acc.authEmail,
          hasRealEmail:
            Boolean(acc.recoveryEmail) &&
            acc.authEmail.toLowerCase() === (acc.recoveryEmail || '').toLowerCase(),
        });
      }
    }

    await upsertMotoristaConvite(current.ownerUid, merged, {
      ativo: activeFlag,
      claimedByUid: driverUid,
    });
  } catch {
    // non-fatal background portal reference sync
  }
}

export async function cleanupDriverPortalOnDelete(
  motorista: Pick<Motorista, 'id' | 'ownerUid' | 'cpf' | 'telefone'>,
  existingAccess?: MotoristaAcesso | null
): Promise<void> {
  const tasks: Array<Promise<unknown>> = [
    deleteDoc(doc(db, 'motorista_acessos', motorista.id)).catch(() => undefined),
  ];

  const inviteHash = await computeInviteHash(motorista.cpf, motorista.telefone);
  if (inviteHash) {
    tasks.push(deleteDoc(doc(db, 'motorista_convites', inviteHash)).catch(() => undefined));
  }

  const phoneCandidates = new Set<string>();
  const p1 = await computePhoneHash(motorista.telefone);
  if (p1) phoneCandidates.add(p1);
  if (existingAccess?.telefoneContato) {
    const p2 = await computePhoneHash(existingAccess.telefoneContato);
    if (p2) phoneCandidates.add(p2);
  }
  if (existingAccess?.portalLogin) {
    const p3 = await computePhoneHash(existingAccess.portalLogin);
    if (p3) phoneCandidates.add(p3);
    const l1 = await computeLoginRouteHash(existingAccess.portalLogin);
    if (l1) phoneCandidates.add(l1);
  }
  for (const hashId of phoneCandidates) {
    tasks.push(deleteDoc(doc(db, 'motorista_rotas_login', hashId)).catch(() => undefined));
  }

  if (motorista.ownerUid) {
    try {
      const qExt = query(
        collection(db, 'motorista_extratos'),
        where('ownerUid', '==', motorista.ownerUid),
        where('motoristaId', '==', motorista.id)
      );
      const snapExt = await getDocs(qExt);
      for (const d of snapExt.docs) {
        tasks.push(deleteDoc(d.ref).catch(() => undefined));
      }
    } catch {
      // non-fatal cleanup
    }
  }

  await Promise.all(tasks);
}

async function resolveDriverUidForMotorista(motoristaId: string): Promise<string> {
  if (!motoristaId) return '';
  try {
    const snap = await getDoc(doc(db, 'motorista_acessos', motoristaId));
    if (snap.exists()) {
      const data = snap.data() as { driverUid?: string };
      return data.driverUid || '';
    }
  } catch {
    // Non-fatal if access doc does not exist yet
  }
  return '';
}

export async function upsertDiaExtrato(
  ownerUid: string,
  dia: {
    id: string;
    motoristaId: string;
    data: string;
    rota: string;
    placa: string;
    kmRodado?: number;
    tipoVeiculo?: TipoVeiculo;
    turno: TurnoTrabalho;
    status: string;
    valorDiaria: number;
    observacoes?: string;
  },
  driverUidOverride?: string
): Promise<void> {
  if (!dia.motoristaId) return;
  const driverUid =
    driverUidOverride !== undefined
      ? driverUidOverride
      : await resolveDriverUidForMotorista(dia.motoristaId);
  const extratoId = `dia_${dia.id}`;
  const refDoc = doc(db, 'motorista_extratos', extratoId);
  const payload = {
    ownerUid,
    driverUid,
    motoristaId: clip(dia.motoristaId, 128),
    origemTipo: 'diaria' as const,
    origemId: clip(dia.id, 128),
    data: clip(dia.data, 20),
    rota: clip(dia.rota, 180),
    placa: clip(dia.placa, 16).toUpperCase(),
    kmRodado: clampKm(dia.kmRodado),
    tipoVeiculo: normalizeTipoVeiculo(dia.tipoVeiculo),
    turno: normalizeTurno(dia.turno),
    status: clip(dia.status, 32) || 'trabalhado',
    valorRepasse: clampMoney(dia.valorDiaria),
    observacoes: clip(dia.observacoes, 500),
  };

  try {
    const existingSnap = await getDoc(refDoc);
    if (existingSnap.exists()) {
      await updateDoc(refDoc, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Keep primary operation resilient
  }
}

export async function upsertFreteExtrato(
  ownerUid: string,
  frete: {
    id: string;
    motoristaId: string;
    origem: string;
    destino: string;
    dataSaida: string;
    placa?: string;
    kmRodado?: number;
    tipoVeiculo?: TipoVeiculo;
    status: string;
    valorRepasse: number;
    observacoes?: string;
  },
  driverUidOverride?: string
): Promise<void> {
  const extratoId = `frete_${frete.id}`;
  const refDoc = doc(db, 'motorista_extratos', extratoId);
  if (!frete.motoristaId) {
    try {
      await deleteDoc(refDoc);
    } catch {
      // ignore if not found
    }
    return;
  }

  const driverUid =
    driverUidOverride !== undefined
      ? driverUidOverride
      : await resolveDriverUidForMotorista(frete.motoristaId);
  const rotaStr =
    frete.origem && frete.destino
      ? `${frete.origem} → ${frete.destino}`
      : frete.origem || frete.destino || 'Frete / Viagem';

  const payload = {
    ownerUid,
    driverUid,
    motoristaId: clip(frete.motoristaId, 128),
    origemTipo: 'frete' as const,
    origemId: clip(frete.id, 128),
    data: clip(frete.dataSaida, 20),
    rota: clip(rotaStr, 180),
    placa: clip(frete.placa, 16).toUpperCase(),
    kmRodado: clampKm(frete.kmRodado),
    tipoVeiculo: normalizeTipoVeiculo(frete.tipoVeiculo),
    turno: '' as const,
    status: clip(frete.status, 32) || 'agendado',
    valorRepasse: clampMoney(frete.valorRepasse),
    observacoes: clip(frete.observacoes, 500),
  };

  try {
    const existingSnap = await getDoc(refDoc);
    if (existingSnap.exists()) {
      await updateDoc(refDoc, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Keep primary operation resilient
  }
}

export async function removeExtratoByOrigem(
  origemTipo: 'diaria' | 'frete',
  origemId: string
): Promise<void> {
  const extratoId = `${origemTipo === 'diaria' ? 'dia' : 'frete'}_${origemId}`;
  try {
    await deleteDoc(doc(db, 'motorista_extratos', extratoId));
  } catch {
    // ignore if absent
  }
}

export async function syncMotoristaExtratosForDriver(params: {
  ownerUid: string;
  motoristaId: string;
  driverUid: string;
  diasTrabalhados: DiaTrabalhado[];
  fretes: Frete[];
  veiculos: Veiculo[];
}): Promise<number> {
  const { ownerUid, motoristaId, driverUid, diasTrabalhados, fretes, veiculos } = params;
  const veiMap = new Map(veiculos.map((v) => [v.id, v]));
  const driverDias = diasTrabalhados.filter((d) => d.motoristaId === motoristaId);
  const driverFretes = fretes.filter((f) => f.motoristaId === motoristaId);

  const tasks: Array<() => Promise<void>> = [
    ...driverDias.map((d) => () =>
      upsertDiaExtrato(
        ownerUid,
        {
          id: d.id,
          motoristaId: d.motoristaId,
          data: d.data,
          rota: d.rota,
          placa: d.placa || (d.veiculoId ? veiMap.get(d.veiculoId)?.placa || '' : ''),
          kmRodado: d.kmRodado,
          tipoVeiculo: d.tipoVeiculo || (d.veiculoId ? veiMap.get(d.veiculoId)?.tipoVeiculo || '' : ''),
          turno: d.turno,
          status: d.status,
          valorDiaria: d.valorDiaria,
          observacoes: d.observacoes,
        },
        driverUid
      )
    ),
    ...driverFretes.map((f) => () => {
      const vei = f.veiculoId ? veiMap.get(f.veiculoId) : undefined;
      return upsertFreteExtrato(
        ownerUid,
        {
          id: f.id,
          motoristaId: f.motoristaId,
          origem: f.origem,
          destino: f.destino,
          dataSaida: f.dataSaida,
          placa: vei?.placa || '',
          kmRodado: f.kmRodado,
          tipoVeiculo: f.tipoVeiculo || vei?.tipoVeiculo || '',
          status: f.status,
          valorRepasse: f.valorRepasse,
          observacoes: f.observacoes,
        },
        driverUid
      );
    }),
  ];

  const CHUNK = 12;
  for (let i = 0; i < tasks.length; i += CHUNK) {
    await Promise.all(tasks.slice(i, i + CHUNK).map((fn) => fn()));
  }
  return tasks.length;
}

export async function fetchDriverAccessByUid(
  driverUid: string
): Promise<MotoristaAcesso | null> {
  const path = 'motorista_acessos';
  try {
    const q = query(collection(db, 'motorista_acessos'), where('driverUid', '==', driverUid));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const first = snap.docs[0];
    return { id: first.id, ...first.data() } as MotoristaAcesso;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeDriverPortalData(
  driverUid: string,
  callbacks: {
    onExtratos: (items: MotoristaExtrato[]) => void;
    onFinancas: (items: MotoristaFinanca[]) => void;
    onError: (err: Error) => void;
  }
): Unsubscribe {
  const extratosQuery = query(
    collection(db, 'motorista_extratos'),
    where('driverUid', '==', driverUid)
  );
  const financasQuery = query(
    collection(db, 'motorista_financas'),
    where('driverUid', '==', driverUid)
  );

  const unsub1 = onSnapshot(
    extratosQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaExtrato);
      list.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
      callbacks.onExtratos(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motorista_extratos');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub2 = onSnapshot(
    financasQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaFinanca);
      list.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
      callbacks.onFinancas(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motorista_financas');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function createMotoristaFinanca(
  driverUid: string,
  motoristaId: string,
  input: {
    descricao: string;
    tipo: TipoFinancaMotorista;
    categoria: string;
    valor: number;
    data: string;
    pago: boolean;
    observacoes?: string;
  }
): Promise<string> {
  const id = generateId('fin');
  const path = `motorista_financas/${id}`;
  try {
    await setDoc(doc(db, 'motorista_financas', id), {
      driverUid,
      motoristaId: clip(motoristaId, 128),
      descricao: clip(input.descricao, 200) || 'Lançamento',
      tipo: input.tipo,
      categoria: clip(input.categoria, 60) || 'Outros',
      valor: clampMoney(input.valor),
      data: clip(input.data, 20),
      pago: Boolean(input.pago),
      observacoes: clip(input.observacoes, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMotoristaFinanca(
  id: string,
  patch: Partial<
    Pick<
      MotoristaFinanca,
      'descricao' | 'tipo' | 'categoria' | 'valor' | 'data' | 'pago' | 'observacoes'
    >
  >
): Promise<void> {
  const path = `motorista_financas/${id}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.descricao !== undefined) clean.descricao = clip(patch.descricao, 200) || 'Lançamento';
  if (patch.tipo !== undefined) clean.tipo = patch.tipo;
  if (patch.categoria !== undefined) clean.categoria = clip(patch.categoria, 60) || 'Outros';
  if (patch.valor !== undefined) clean.valor = clampMoney(patch.valor);
  if (patch.data !== undefined) clean.data = clip(patch.data, 20);
  if (patch.pago !== undefined) clean.pago = Boolean(patch.pago);
  if (patch.observacoes !== undefined) clean.observacoes = clip(patch.observacoes, 400);

  try {
    await updateDoc(doc(db, 'motorista_financas', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMotoristaFinanca(id: string): Promise<void> {
  const path = `motorista_financas/${id}`;
  try {
    await deleteDoc(doc(db, 'motorista_financas', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
