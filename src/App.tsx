import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Truck,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  deleteFleetDocumentFile,
  extractFriendlyErrorMessage,
  firebaseProjectId,
  testFirestoreConnection,
} from './lib/firebase';
import {
  buildDriverWhatsappUrl,
  DECLINIO_PRESETS,
  evaluateDateStatus,
  exportFleetToExcel,
  formatBrl,
  formatCepMask,
  formatCpfMask,
  formatDatePtBr,
  formatIsoDateTimePtBr,
  formatPhoneMask,
  formatPlateMask,
  generatePendencias,
  getTodayIso,
  isValidBrazilianCpf,
  normalizeDigitsOnly,
  normalizePlateOnly,
  SITUACAO_LABELS,
  STATUS_DIA_LABELS,
  suggestSituacaoMotorista,
  suggestSituacaoVeiculo,
  TURNO_TRABALHO_LABELS,
} from './lib/compliance';
import {
  deleteDocumento,
  deleteMotoristaCascade,
  deleteProprietarioCascade,
  deleteVeiculo,
  subscribeFleetData,
  updateDocumento,
  updateMotorista,
  updateProprietario,
  updateVeiculo,
} from './lib/fleetService';
import {
  cleanupDriverPortalOnDelete,
  fetchDriverAccessByUid,
  fetchDriverSolicitacaoByUid,
  formatBrazilianPhone,
  requestDriverPasswordRecovery,
  resolveDriverAuthCandidates,
  selfRegisterDriverPortal,
  subscribeDriverPortalData,
  syncAllMotoristaConvites,
  syncMotoristaExtratosForDriver,
  syncPortalConfig,
} from './lib/driverPortalService';
import type {
  CategoriaFinanceira,
  DiaTrabalhado,
  Documento,
  Frete,
  LancamentoFinanceiro,
  Motorista,
  MotoristaAcesso,
  MotoristaExtrato,
  MotoristaFinanca,
  MotoristaRecuperacao,
  MotoristaSolicitacao,
  Proprietario,
  SituacaoCadastral,
  StatusDocumento,
  TarifaTabela,
  TipoVeiculo,
  Veiculo,
} from './types/fleet';
import { DocStatusIndicator, SituacaoIndicator } from './components/StatusTag';
import { EditableCell } from './components/EditableCell';
import { DocumentUploadModal } from './components/DocumentUploadModal';
import { ManualEntryModal, type ManualModalMode } from './components/ManualEntryModal';
import { EditEntityModal, type EditableEntity } from './components/EditEntityModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { OwnerDetailDrawer } from './components/OwnerDetailDrawer';
import { DriverDetailDrawer } from './components/DriverDetailDrawer';
import { DriverImportModal } from './components/DriverImportModal';
import { FinanceiroSection } from './components/FinanceiroSection';
import { FretesSection } from './components/FretesSection';
import { ScrollableTableCard } from './components/ScrollableTableCard';
import { DriverPortalView } from './components/DriverPortalView';
import { PortalMotoristasSection } from './components/PortalMotoristasSection';
import { DriverAccessModal } from './components/DriverAccessModal';

type NavSection =
  | 'painel'
  | 'motoristas'
  | 'veiculos'
  | 'proprietarios'
  | 'documentos'
  | 'financeiro'
  | 'fretes'
  | 'portal_motoristas';

type ThemeMode = 'dark' | 'light';

const ADMIN_EMAIL = 'joaomacedogondim22@gmail.com';

const SITUACAO_OPTIONS: Array<{ value: 'todos' | SituacaoCadastral; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'aprovado', label: 'Aprovado' },
  { value: 'declinio', label: 'Declínio' },
  { value: 'em_analise', label: 'Em Análise' },
  { value: 'pendente', label: 'Em Revisão' },
  { value: 'documentacao_vencida', label: 'Documentação Vencida' },
];

const TIPO_VEICULO_OPTIONS: Array<{ value: 'todos' | TipoVeiculo; label: string }> = [
  { value: 'todos', label: 'Todos os Tipos' },
  { value: 'Van', label: 'Van' },
  { value: 'HR', label: 'HR' },
  { value: 'VUC', label: 'VUC' },
  { value: 'Médio', label: 'Médio' },
];

function BrandEmblem() {
  return (
    <svg
      viewBox="0 0 36 36"
      className="h-9 w-9 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="elnathanBrandGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="9" fill="url(#elnathanBrandGrad)" />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="white" strokeOpacity="0.16" />
      <path
        d="M8 12h12.5v10H8V12Zm12.5 3.5h4.7L28 19v3h-7.5v-6.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12.5" cy="24.2" r="2.1" fill="#FFFFFF" />
      <circle cx="24.5" cy="24.2" r="2.1" fill="#FFFFFF" />
    </svg>
  );
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('elnathan_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('elnathan_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  function toggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const authOperationBusyRef = useRef(false);
  const lastConviteSyncKeyRef = useRef('');
  const syncedDriverBackfillRef = useRef<Set<string>>(new Set());

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionUnlocked, setSessionUnlocked] = useState(false);
  const [loginPortalTab, setLoginPortalTab] = useState<'admin' | 'motorista'>('admin');
  const [driverAuthView, setDriverAuthView] = useState<'login' | 'register' | 'forgot'>('login');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [driverLoginInput, setDriverLoginInput] = useState('');
  const [driverPasswordInput, setDriverPasswordInput] = useState('');
  const [showDriverPassword, setShowDriverPassword] = useState(false);

  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [regNome, setRegNome] = useState('');
  const [regTelefone, setRegTelefone] = useState('');
  const [regCpf, setRegCpf] = useState('');
  const [regCnh, setRegCnh] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPlaca, setRegPlaca] = useState('');
  const [regTipoVeiculo, setRegTipoVeiculo] = useState<TipoVeiculo>('');
  const [regChavePix, setRegChavePix] = useState('');
  const [regBancoNome, setRegBancoNome] = useState('');
  const [regPixTitular, setRegPixTitular] = useState('');
  const [regCep, setRegCep] = useState('');
  const [regEndereco, setRegEndereco] = useState('');
  const [regCidadeUf, setRegCidadeUf] = useState('');
  const [regEmergenciaNome, setRegEmergenciaNome] = useState('');
  const [regEmergenciaTel, setRegEmergenciaTel] = useState('');
  const [regCnhFile, setRegCnhFile] = useState<File | null>(null);
  const [regCrlvFile, setRegCrlvFile] = useState<File | null>(null);
  const [regCepLoading, setRegCepLoading] = useState(false);
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [forgotTelefone, setForgotTelefone] = useState('');
  const [forgotCpf, setForgotCpf] = useState('');
  const [authSuccessNotice, setAuthSuccessNotice] = useState('');

  const [driverSessionAccess, setDriverSessionAccess] = useState<MotoristaAcesso | null>(null);
  const [driverPendingSolicitacao, setDriverPendingSolicitacao] =
    useState<MotoristaSolicitacao | null>(null);
  const [driverExtratos, setDriverExtratos] = useState<MotoristaExtrato[]>([]);
  const [driverFinancas, setDriverFinancas] = useState<MotoristaFinanca[]>([]);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState('');
  const [proprietarios, setProprietarios] = useState<Proprietario[]>([]);
  const [motoristas, setMotoristas] = useState<Motorista[]>([]);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [lancamentos, setLancamentos] = useState<LancamentoFinanceiro[]>([]);
  const [categoriasFinanceiras, setCategoriasFinanceiras] = useState<CategoriaFinanceira[]>([]);
  const [fretes, setFretes] = useState<Frete[]>([]);
  const [diasTrabalhados, setDiasTrabalhados] = useState<DiaTrabalhado[]>([]);
  const [tarifasTabela, setTarifasTabela] = useState<TarifaTabela[]>([]);
  const [motoristaAcessos, setMotoristaAcessos] = useState<MotoristaAcesso[]>([]);
  const [motoristaExtratos, setMotoristaExtratos] = useState<MotoristaExtrato[]>([]);
  const [motoristaSolicitacoes, setMotoristaSolicitacoes] = useState<MotoristaSolicitacao[]>([]);
  const [motoristaRecuperacoes, setMotoristaRecuperacoes] = useState<MotoristaRecuperacao[]>([]);
  const [accessModalMotorista, setAccessModalMotorista] = useState<Motorista | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('painel');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [situacaoFilter, setSituacaoFilter] = useState<'todos' | SituacaoCadastral>('todos');
  const [tipoVeiculoFilter, setTipoVeiculoFilter] = useState<'todos' | TipoVeiculo>('todos');
  const [proprietarioFilter, setProprietarioFilter] = useState<string>('todos');
  const [pendenciaTab, setPendenciaTab] = useState<'documentos' | 'vencimentos'>('documentos');
  const [vencimentoWindowFilter, setVencimentoWindowFilter] = useState<
    'todos' | 'vencidos' | '7d' | '15d' | '30d'
  >('todos');

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [manualModalMode, setManualModalMode] = useState<ManualModalMode | null>(null);
  const [editingEntity, setEditingEntity] = useState<EditableEntity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'motorista' | 'veiculo' | 'proprietario' | 'documento';
    id: string;
    title: string;
    warning?: string;
  } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [selectedOwnerId, setSelectedOwnerId] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [importDriversOpen, setImportDriversOpen] = useState(false);
  const [copiedPixDriverId, setCopiedPixDriverId] = useState<string | null>(null);
  const [declinioPrompt, setDeclinioPrompt] = useState<{
    motorista: Motorista;
    motivo: string;
  } | null>(null);
  const [savingDeclinio, setSavingDeclinio] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    void testFirestoreConnection();

    let active = true;

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (authOperationBusyRef.current) return;

      const storedToken = localStorage.getItem('elnathan_session_token') || '';
      const validSession = storedToken
        ? await fetch('/api/auth/verify', { headers: { 'X-Session-Token': storedToken } })
            .then((r) => r.ok)
            .catch(() => false)
        : false;
      if (!active || authOperationBusyRef.current) return;

      const isAdminOrOperator =
        Boolean(nextUser) &&
        validSession &&
        (nextUser!.isAnonymous ||
          nextUser!.email?.toLowerCase() === 'operador@elnathantransportes.com.br' ||
          nextUser!.email?.toLowerCase() === ADMIN_EMAIL);

      if (isAdminOrOperator) {
        setDriverSessionAccess(null);
        setDriverPendingSolicitacao(null);
        setSessionUnlocked(true);
        setUser(nextUser);
        setAuthReady(true);
        return;
      }

      if (nextUser && !nextUser.isAnonymous) {
        try {
          const access = await fetchDriverAccessByUid(nextUser.uid);
          if (!active || authOperationBusyRef.current) return;
          if (access && access.ativo) {
            setSessionUnlocked(false);
            setDriverPendingSolicitacao(null);
            setDriverSessionAccess(access);
            setUser(nextUser);
            setAuthReady(true);
            return;
          }
          if (access && !access.ativo) {
            setAuthError(
              'Seu acesso ao Portal do Motorista está bloqueado. Procure a El Nathan Transportes.'
            );
            await signOut(auth);
            if (!active) return;
          } else {
            const sol = await fetchDriverSolicitacaoByUid(nextUser.uid);
            if (!active || authOperationBusyRef.current) return;
            if (sol) {
              setSessionUnlocked(false);
              setDriverSessionAccess(null);
              setDriverPendingSolicitacao(sol);
              setUser(nextUser);
              setAuthReady(true);
              return;
            }
          }
        } catch {
          // ignore if stale non-driver auth
        }
      }

      setSessionUnlocked(false);
      setDriverSessionAccess(null);
      setDriverPendingSolicitacao(null);
      setUser(nextUser);
      setAuthReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!user || !sessionUnlocked) {
      setProprietarios([]);
      setMotoristas([]);
      setVeiculos([]);
      setDocumentos([]);
      setLancamentos([]);
      setCategoriasFinanceiras([]);
      setFretes([]);
      setDiasTrabalhados([]);
      setTarifasTabela([]);
      setMotoristaAcessos([]);
      setMotoristaExtratos([]);
      setMotoristaSolicitacoes([]);
      setMotoristaRecuperacoes([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setDataError('');
    void syncPortalConfig(user.uid);
    const isAdminUser =
      Boolean(user.emailVerified) && user.email?.toLowerCase() === ADMIN_EMAIL;

    const unsub = subscribeFleetData(user.uid, isAdminUser, {
      onProprietarios: (items) => {
        setProprietarios(items);
        setLoadingData(false);
      },
      onMotoristas: (items) => {
        setMotoristas(items);
        setLoadingData(false);
      },
      onVeiculos: (items) => {
        setVeiculos(items);
        setLoadingData(false);
      },
      onDocumentos: (items) => {
        setDocumentos(items);
        setLoadingData(false);
      },
      onFinanceiro: (items) => {
        setLancamentos(items);
      },
      onCategoriasFinanceiras: (items) => {
        setCategoriasFinanceiras(items);
      },
      onFretes: (items) => {
        setFretes(items);
      },
      onDiasTrabalhados: (items) => {
        setDiasTrabalhados(items);
      },
      onTarifasTabela: (items) => {
        setTarifasTabela(items);
      },
      onMotoristaAcessos: (items) => {
        setMotoristaAcessos(items);
      },
      onMotoristaExtratos: (items) => {
        setMotoristaExtratos(items);
      },
      onMotoristaSolicitacoes: (items) => {
        setMotoristaSolicitacoes(items);
      },
      onMotoristaRecuperacoes: (items) => {
        setMotoristaRecuperacoes(items);
      },
      onError: (err) => {
        setDataError(extractFriendlyErrorMessage(err, 'Erro ao carregar dados do sistema.'));
        setLoadingData(false);
      },
    });

    return unsub;
  }, [user, sessionUnlocked]);

  useEffect(() => {
    if (!user || !sessionUnlocked || motoristas.length === 0) return;
    const syncKey = motoristas
      .map((m) => {
        const acc = motoristaAcessos.find((a) => a.motoristaId === m.id);
        return `${m.id}:${m.cpf}:${m.telefone}:${acc?.driverUid || ''}:${acc?.ativo ?? true}`;
      })
      .join('|');
    if (syncKey === lastConviteSyncKeyRef.current) return;
    lastConviteSyncKeyRef.current = syncKey;
    void syncAllMotoristaConvites(user.uid, motoristas, motoristaAcessos);
  }, [user, sessionUnlocked, motoristas, motoristaAcessos]);

  useEffect(() => {
    if (!user || !sessionUnlocked || motoristaAcessos.length === 0) return;
    const extratoMap = new Map(motoristaExtratos.map((e) => [e.id, e]));
    for (const acc of motoristaAcessos) {
      if (!acc.ativo || !acc.driverUid) continue;
      const driverDias = diasTrabalhados.filter((d) => d.motoristaId === acc.motoristaId);
      const driverFretes = fretes.filter((f) => f.motoristaId === acc.motoristaId);
      const needsSync =
        driverDias.some((d) => extratoMap.get(`dia_${d.id}`)?.driverUid !== acc.driverUid) ||
        driverFretes.some((f) => extratoMap.get(`frete_${f.id}`)?.driverUid !== acc.driverUid);
      const cacheKey = `${acc.motoristaId}:${acc.driverUid}:${driverDias.length}:${driverFretes.length}`;
      if (needsSync && !syncedDriverBackfillRef.current.has(cacheKey)) {
        syncedDriverBackfillRef.current.add(cacheKey);
        void syncMotoristaExtratosForDriver({
          ownerUid: user.uid,
          motoristaId: acc.motoristaId,
          driverUid: acc.driverUid,
          diasTrabalhados,
          fretes,
          veiculos,
        });
      }
    }
  }, [user, sessionUnlocked, motoristaAcessos, motoristaExtratos, diasTrabalhados, fretes, veiculos]);

  useEffect(() => {
    if (!user || !driverSessionAccess) {
      setDriverExtratos([]);
      setDriverFinancas([]);
      return;
    }

    const unsub = subscribeDriverPortalData(user.uid, {
      onExtratos: (items) => {
        setDriverExtratos(items);
      },
      onFinancas: (items) => {
        setDriverFinancas(items);
      },
      onError: (err) => {
        setToast({
          type: 'error',
          text: extractFriendlyErrorMessage(err, 'Erro ao carregar portal do motorista.'),
        });
      },
    });

    return unsub;
  }, [user, driverSessionAccess]);

  function showToast(type: 'success' | 'error', text: string) {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }

  async function handlePasswordLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setNeedsProviderSetup(false);
    setSigningIn(true);
    authOperationBusyRef.current = true;

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });

      const rawText = await res.text();
      let data: {
        ok?: boolean;
        sessionToken?: string;
        operatorEmail?: string;
        operatorPassword?: string;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.sessionToken || !data.operatorEmail || !data.operatorPassword) {
        setAuthError(
          data.error ||
            (res.status === 404
              ? 'Serviço de autenticação (/api/auth/login) não encontrado no servidor.'
              : 'Senha incorreta ou falha ao validar acesso.')
        );
        return;
      }

      localStorage.setItem('elnathan_session_token', data.sessionToken);

      try {
        await signInWithEmailAndPassword(auth, data.operatorEmail, data.operatorPassword);
      } catch (signInErr) {
        const code = (signInErr as { code?: string })?.code || '';
        if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
          try {
            await createUserWithEmailAndPassword(auth, data.operatorEmail, data.operatorPassword);
          } catch (createErr) {
            const createCode = (createErr as { code?: string })?.code || '';
            if (
              createCode === 'auth/operation-not-allowed' ||
              createCode === 'auth/admin-restricted-operation'
            ) {
              await signInAnonymously(auth);
            } else {
              throw createErr;
            }
          }
        } else if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/admin-restricted-operation'
        ) {
          await signInAnonymously(auth);
        } else {
          throw signInErr;
        }
      }

      setDriverPendingSolicitacao(null);
      setDriverSessionAccess(null);
      setUser(auth.currentUser);
      setSessionUnlocked(true);
      setPasswordInput('');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        setNeedsProviderSetup(true);
        setAuthError(
          'Senha validada, mas o provedor E-mail/senha ainda precisa ser ativado no Firebase Console para liberar o banco de dados.'
        );
      } else {
        setAuthError(
          extractFriendlyErrorMessage(err, 'Não foi possível iniciar a sessão no sistema.')
        );
      }
    } finally {
      authOperationBusyRef.current = false;
      setSigningIn(false);
    }
  }

  async function handleDriverLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccessNotice('');
    setNeedsProviderSetup(false);

    const candidates = await resolveDriverAuthCandidates(driverLoginInput);
    if (candidates.length === 0) {
      setAuthError('Informe seu celular com DDD (ou CPF/usuário cadastrado).');
      return;
    }
    if (!driverPasswordInput.trim()) {
      setAuthError('Informe sua senha de acesso.');
      return;
    }

    setSigningIn(true);
    authOperationBusyRef.current = true;
    try {
      localStorage.removeItem('elnathan_session_token');
      setSessionUnlocked(false);

      let signedInUser: User | null = null;
      let lastSignInErr: unknown = null;
      for (const candidateEmail of candidates) {
        try {
          const cred = await signInWithEmailAndPassword(
            auth,
            candidateEmail,
            driverPasswordInput.trim()
          );
          signedInUser = cred.user;
          break;
        } catch (err) {
          lastSignInErr = err;
          const code = (err as { code?: string })?.code || '';
          if (
            code === 'auth/operation-not-allowed' ||
            code === 'auth/admin-restricted-operation' ||
            code === 'auth/too-many-requests'
          ) {
            throw err;
          }
        }
      }

      if (!signedInUser) {
        throw lastSignInErr || new Error('Login ou senha incorretos.');
      }

      const access = await fetchDriverAccessByUid(signedInUser.uid);
      if (access) {
        if (!access.ativo) {
          await signOut(auth);
          setAuthError(
            'Seu acesso ao Portal do Motorista está bloqueado no momento. Procure a El Nathan Transportes.'
          );
          return;
        }
        setDriverPendingSolicitacao(null);
        setDriverSessionAccess(access);
        setUser(signedInUser);
        setDriverPasswordInput('');
        return;
      }

      const sol = await fetchDriverSolicitacaoByUid(signedInUser.uid);
      if (sol) {
        setDriverSessionAccess(null);
        setDriverPendingSolicitacao(sol);
        setUser(signedInUser);
        setDriverPasswordInput('');
        return;
      }

      await signOut(auth);
      setAuthError(
        'Cadastro não encontrado no Portal. Clique em "Primeiro acesso? Fazer meu cadastro" abaixo.'
      );
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        setNeedsProviderSetup(true);
        setAuthError(
          'O provedor E-mail/senha precisa estar ativo no Firebase Authentication para login dos motoristas.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setAuthError(
          'Celular/login ou senha incorretos. Confira seus dados ou use "Esqueci minha senha".'
        );
      } else if (code === 'auth/too-many-requests') {
        setAuthError('Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.');
      } else {
        setAuthError(
          extractFriendlyErrorMessage(err, 'Falha ao entrar no Portal do Motorista.')
        );
      }
    } finally {
      authOperationBusyRef.current = false;
      setSigningIn(false);
    }
  }

  async function handleRegLookupCep(rawCep?: string) {
    const digits = normalizeDigitsOnly(rawCep ?? regCep);
    if (digits.length !== 8) return;
    setRegCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        erro?: boolean;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
      };
      if (data.erro) return;
      const logradouro = [data.logradouro, data.bairro].filter(Boolean).join(' - ');
      const cidade = [data.localidade, data.uf].filter(Boolean).join('/');
      if (logradouro) setRegEndereco((prev) => prev || logradouro);
      if (cidade) setRegCidadeUf(cidade);
    } catch {
      // ignore offline CEP lookup failure
    } finally {
      setRegCepLoading(false);
    }
  }

  function handleAdvanceRegisterStep1() {
    setAuthError('');
    if (regNome.trim().length < 3) {
      setAuthError('Informe seu nome completo.');
      return;
    }
    if (normalizeDigitsOnly(regTelefone).length < 10) {
      setAuthError('Informe seu celular com DDD (ex.: (11) 99999-8888).');
      return;
    }
    if (!isValidBrazilianCpf(regCpf)) {
      setAuthError('CPF inválido. Confira os 11 dígitos digitados.');
      return;
    }
    if (regPassword.trim().length < 6) {
      setAuthError('Crie uma senha com pelo menos 6 caracteres.');
      return;
    }
    if (regPassword.trim() !== regConfirmPassword.trim()) {
      setAuthError('A confirmação da senha não confere.');
      return;
    }
    setRegStep(2);
  }

  async function handleDriverRegister(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccessNotice('');
    setNeedsProviderSetup(false);

    if (regPassword.trim() !== regConfirmPassword.trim()) {
      setAuthError('A confirmação da senha não confere.');
      return;
    }
    if (!isValidBrazilianCpf(regCpf)) {
      setAuthError('CPF inválido. Confira os 11 dígitos digitados.');
      return;
    }

    setSigningIn(true);
    authOperationBusyRef.current = true;
    try {
      localStorage.removeItem('elnathan_session_token');
      setSessionUnlocked(false);

      const res = await selfRegisterDriverPortal({
        nomeCompleto: regNome,
        cpf: regCpf,
        telefone: regTelefone,
        recoveryEmail: regEmail,
        placa: regPlaca,
        tipoVeiculo: regTipoVeiculo,
        cnh: regCnh,
        chavePix: regChavePix,
        bancoNome: regBancoNome,
        pixTitular: regPixTitular,
        cep: regCep,
        endereco: regEndereco,
        cidadeUf: regCidadeUf,
        contatoEmergenciaNome: regEmergenciaNome,
        contatoEmergenciaTelefone: regEmergenciaTel,
        cnhFile: regCnhFile,
        crlvFile: regCrlvFile,
        password: regPassword,
      });

      if (res.status === 'ativado') {
        setDriverPendingSolicitacao(null);
        setDriverSessionAccess(res.access);
        setUser(auth.currentUser);
      } else {
        setDriverSessionAccess(null);
        setDriverPendingSolicitacao(res.solicitacao);
        setUser(auth.currentUser);
      }
      setRegPassword('');
      setRegConfirmPassword('');
      setRegCnhFile(null);
      setRegCrlvFile(null);
      setRegStep(1);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        setNeedsProviderSetup(true);
        setAuthError(
          'O provedor E-mail/senha precisa estar ativo no Firebase Authentication para criar contas de motoristas.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setAuthError(
          'Este celular ou e-mail já possui cadastro. Volte para "Entrar" ou clique em "Esqueci minha senha".'
        );
      } else if (code === 'auth/weak-password') {
        setAuthError('A senha precisa ter pelo menos 6 caracteres.');
      } else {
        setAuthError(extractFriendlyErrorMessage(err, 'Erro ao concluir cadastro.'));
      }
    } finally {
      authOperationBusyRef.current = false;
      setSigningIn(false);
    }
  }

  async function handleDriverForgotPassword(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccessNotice('');
    setSigningIn(true);

    try {
      const res = await requestDriverPasswordRecovery({
        telefoneRaw: forgotTelefone,
        cpfRaw: forgotCpf,
      });

      if (res.mode === 'email_sent') {
        setAuthSuccessNotice(
          `Link de redefinição enviado para o e-mail ${res.emailMasked}. Confira sua caixa de entrada e spam.`
        );
      } else {
        setAuthSuccessNotice(
          `Pedido confirmado para ${res.motoristaNome}! A El Nathan Transportes recebeu sua solicitação e enviará sua nova senha para o celular ${res.telefoneMascarado}.`
        );
      }
    } catch (err) {
      setAuthError(
        extractFriendlyErrorMessage(err, 'Não foi possível solicitar a recuperação de senha.')
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleCheckSolicitacaoStatus() {
    if (!user) return;
    setSigningIn(true);
    try {
      const access = await fetchDriverAccessByUid(user.uid);
      if (access && access.ativo) {
        setDriverPendingSolicitacao(null);
        setDriverSessionAccess(access);
        return;
      }
      const sol = await fetchDriverSolicitacaoByUid(user.uid);
      if (sol) {
        setDriverPendingSolicitacao(sol);
        showToast(
          sol.status === 'recusado' ? 'error' : 'success',
          sol.status === 'recusado'
            ? 'Seu cadastro não foi aprovado. Entre em contato com a El Nathan.'
            : 'Seu cadastro ainda está aguardando aprovação da El Nathan Transportes.'
        );
      }
    } catch {
      // ignore check error
    } finally {
      setSigningIn(false);
    }
  }

  async function handleLogout() {
    localStorage.removeItem('elnathan_session_token');
    setSessionUnlocked(false);
    setDriverSessionAccess(null);
    setDriverPendingSolicitacao(null);
    setDriverExtratos([]);
    setDriverFinancas([]);
    await signOut(auth);
  }

  const propMap = useMemo(
    () => new Map(proprietarios.map((p) => [p.id, p])),
    [proprietarios]
  );

  const motMap = useMemo(() => new Map(motoristas.map((m) => [m.id, m])), [motoristas]);

  const motPlateByVehicleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of veiculos) {
      if (v.motoristaId && v.placa && !map.has(v.motoristaId)) {
        map.set(v.motoristaId, v.placa);
      }
    }
    return map;
  }, [veiculos]);

  const motTipoByVehicleMap = useMemo(() => {
    const map = new Map<string, TipoVeiculo>();
    for (const v of veiculos) {
      if (v.motoristaId && v.tipoVeiculo && !map.has(v.motoristaId)) {
        map.set(v.motoristaId, v.tipoVeiculo);
      }
    }
    return map;
  }, [veiculos]);

  const driverRowStatusMap = useMemo(() => {
    const map = new Map<
      string,
      {
        invalidCpf: boolean;
        missingCnh: boolean;
        missingCrlv: boolean;
        missingPix: boolean;
      }
    >();

    for (const m of motoristas) {
      const motPlate = normalizePlateOnly(m.placa);
      const linkedIds = new Set(
        veiculos
          .filter(
            (v) =>
              v.motoristaId === m.id ||
              (motPlate.length >= 7 && normalizePlateOnly(v.placa) === motPlate)
          )
          .map((v) => v.id)
      );

      let hasCnh = false;
      let hasCrlv = false;
      for (const d of documentos) {
        const belongsToDriver =
          (d.entidadeTipo === 'motorista' && d.entidadeId === m.id) ||
          (d.entidadeTipo === 'veiculo' && linkedIds.has(d.entidadeId));
        if (!belongsToDriver || !d.arquivoUrl) continue;
        if (d.tipoDocumento === 'CNH') hasCnh = true;
        if (d.tipoDocumento === 'CRLV') hasCrlv = true;
      }

      const cpfDigits = normalizeDigitsOnly(m.cpf);
      const invalidCpf = cpfDigits.length === 11 && !isValidBrazilianCpf(cpfDigits);
      const hasVehicleRef = Boolean(motPlate || linkedIds.size > 0);
      map.set(m.id, {
        invalidCpf,
        missingCnh: !hasCnh,
        missingCrlv: hasVehicleRef && !hasCrlv,
        missingPix: !m.chavePix?.trim(),
      });
    }

    return map;
  }, [motoristas, veiculos, documentos]);

  const pendencias = useMemo(
    () => generatePendencias(motoristas, veiculos, proprietarios, documentos),
    [motoristas, veiculos, proprietarios, documentos]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const normalizedSearchDigits = searchQuery.replace(/\D/g, '');

  const filteredMotoristas = useMemo(() => {
    const normalizedAlphaNum = normalizedSearch.replace(/[^a-z0-9]/g, '');
    return motoristas.filter((m) => {
      if (situacaoFilter !== 'todos' && m.situacaoCadastral !== situacaoFilter) return false;
      const effectiveTipo = m.tipoVeiculo || motTipoByVehicleMap.get(m.id) || '';
      if (tipoVeiculoFilter !== 'todos' && effectiveTipo !== tipoVeiculoFilter) return false;
      if (proprietarioFilter !== 'todos' && m.proprietarioId !== proprietarioFilter) return false;
      if (!normalizedSearch) return true;
      const propName = propMap.get(m.proprietarioId)?.nomeCompleto.toLowerCase() || '';
      const cpfDigits = m.cpf.replace(/\D/g, '');
      const cnhDigits = m.cnh.replace(/\D/g, '');
      const telDigits = m.telefone.replace(/\D/g, '');
      const plateText = (m.placa || motPlateByVehicleMap.get(m.id) || '').toLowerCase();
      const plateClean = plateText.replace(/[^a-z0-9]/g, '');
      const situacaoLabel = (SITUACAO_LABELS[m.situacaoCadastral] || '').toLowerCase();
      return (
        m.nomeCompleto.toLowerCase().includes(normalizedSearch) ||
        m.cpf.toLowerCase().includes(normalizedSearch) ||
        m.cnh.toLowerCase().includes(normalizedSearch) ||
        m.telefone.toLowerCase().includes(normalizedSearch) ||
        (normalizedSearchDigits.length >= 2 &&
          (cpfDigits.includes(normalizedSearchDigits) ||
            cnhDigits.includes(normalizedSearchDigits) ||
            telDigits.includes(normalizedSearchDigits))) ||
        plateText.includes(normalizedSearch) ||
        (normalizedAlphaNum.length >= 2 && plateClean.includes(normalizedAlphaNum)) ||
        effectiveTipo.toLowerCase().includes(normalizedSearch) ||
        (m.rotaPadrao || '').toLowerCase().includes(normalizedSearch) ||
        (m.chavePix || '').toLowerCase().includes(normalizedSearch) ||
        (m.cidadeUf || '').toLowerCase().includes(normalizedSearch) ||
        (m.kmPadrao ? String(m.kmPadrao).includes(normalizedSearch) : false) ||
        (m.observacoes || '').toLowerCase().includes(normalizedSearch) ||
        situacaoLabel.includes(normalizedSearch) ||
        propName.includes(normalizedSearch)
      );
    });
  }, [
    motoristas,
    situacaoFilter,
    tipoVeiculoFilter,
    proprietarioFilter,
    normalizedSearch,
    normalizedSearchDigits,
    propMap,
    motPlateByVehicleMap,
    motTipoByVehicleMap,
  ]);

  const filteredVeiculos = useMemo(() => {
    return veiculos.filter((v) => {
      if (situacaoFilter !== 'todos' && v.situacaoCadastral !== situacaoFilter) return false;
      if (tipoVeiculoFilter !== 'todos' && v.tipoVeiculo !== tipoVeiculoFilter) return false;
      if (proprietarioFilter !== 'todos' && v.proprietarioId !== proprietarioFilter) return false;
      if (!normalizedSearch) return true;
      const prop = propMap.get(v.proprietarioId);
      const mot = motMap.get(v.motoristaId);
      const propDigits = prop?.cpfCnpj.replace(/\D/g, '') || '';
      return (
        v.placa.toLowerCase().includes(normalizedSearch) ||
        v.modelo.toLowerCase().includes(normalizedSearch) ||
        v.marca.toLowerCase().includes(normalizedSearch) ||
        v.renavam.toLowerCase().includes(normalizedSearch) ||
        (prop?.nomeCompleto.toLowerCase().includes(normalizedSearch) ?? false) ||
        (normalizedSearchDigits.length >= 3 && propDigits.includes(normalizedSearchDigits)) ||
        (mot?.nomeCompleto.toLowerCase().includes(normalizedSearch) ?? false)
      );
    });
  }, [
    veiculos,
    situacaoFilter,
    tipoVeiculoFilter,
    proprietarioFilter,
    normalizedSearch,
    normalizedSearchDigits,
    propMap,
    motMap,
  ]);

  const filteredProprietarios = useMemo(() => {
    return proprietarios.filter((p) => {
      if (situacaoFilter !== 'todos' && p.situacaoCadastral !== situacaoFilter) return false;
      if (!normalizedSearch) return true;
      const docDigits = p.cpfCnpj.replace(/\D/g, '');
      const hasMatchingVehicle = veiculos.some(
        (v) => v.proprietarioId === p.id && v.placa.toLowerCase().includes(normalizedSearch)
      );
      return (
        p.nomeCompleto.toLowerCase().includes(normalizedSearch) ||
        p.cpfCnpj.toLowerCase().includes(normalizedSearch) ||
        (normalizedSearchDigits.length >= 3 && docDigits.includes(normalizedSearchDigits)) ||
        hasMatchingVehicle
      );
    });
  }, [proprietarios, veiculos, situacaoFilter, normalizedSearch, normalizedSearchDigits]);

  const filteredDocumentos = useMemo(() => {
    return documentos.filter((d) => {
      if (!normalizedSearch) return true;
      return (
        d.nomeArquivo.toLowerCase().includes(normalizedSearch) ||
        d.entidadeNome.toLowerCase().includes(normalizedSearch) ||
        d.tipoDocumento.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [documentos, normalizedSearch]);

  const filteredPendencias = useMemo(() => {
    return pendencias.filter((p) => {
      if (vencimentoWindowFilter === 'vencidos' && p.categoria !== 'vencido') return false;
      if (vencimentoWindowFilter === '7d') {
        if (p.categoria === 'vencido') return false;
        if (p.diasRestantes === undefined || p.diasRestantes < 0 || p.diasRestantes > 7) {
          return false;
        }
      }
      if (vencimentoWindowFilter === '15d') {
        if (p.categoria === 'vencido') return false;
        if (p.diasRestantes === undefined || p.diasRestantes < 0 || p.diasRestantes > 15) {
          return false;
        }
      }
      if (vencimentoWindowFilter === '30d') {
        if (p.categoria === 'vencido') return false;
        if (p.diasRestantes === undefined || p.diasRestantes < 0 || p.diasRestantes > 30) {
          return false;
        }
      }
      if (!normalizedSearch) return true;
      return (
        p.entidadeTitulo.toLowerCase().includes(normalizedSearch) ||
        p.descricao.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [pendencias, vencimentoWindowFilter, normalizedSearch]);

  // Dashboard Metrics
  const kpis = useMemo(() => {
    const motAprovados = motoristas.filter((m) => m.situacaoCadastral === 'aprovado').length;
    const motEmAnalise = motoristas.filter(
      (m) => m.situacaoCadastral === 'em_analise' || m.situacaoCadastral === 'pendente'
    ).length;
    const veiDisponiveis = veiculos.filter(
      (v) =>
        v.situacaoCadastral === 'aprovado' &&
        evaluateDateStatus(v.validadeCrlv) !== 'vencido'
    ).length;
    const currentMonth = getTodayIso().slice(0, 7);
    const diasMes = diasTrabalhados.filter((d) => d.data.startsWith(currentMonth));
    const diasTrabalhadosMes = diasMes.filter((d) => d.status === 'trabalhado').length;
    const motoristasAtivosMes = new Set(
      diasMes.filter((d) => d.status === 'trabalhado').map((d) => d.motoristaId)
    ).size;
    const totalDiariasMes = diasMes.reduce((acc, d) => acc + (d.valorDiaria || 0), 0);
    const vencidosCount = pendencias.filter((p) => p.categoria === 'vencido').length;

    return {
      totalMotoristas: motoristas.length,
      motAprovados,
      motEmAnalise,
      totalVeiculos: veiculos.length,
      veiDisponiveis,
      diasTrabalhadosMes,
      motoristasAtivosMes,
      totalDiariasMes,
      vencidosCount,
      totalVencimentos: pendencias.length,
      totalProprietarios: proprietarios.length,
    };
  }, [motoristas, veiculos, proprietarios, pendencias, diasTrabalhados]);

  const selectedOwner = useMemo(
    () => proprietarios.find((p) => p.id === selectedOwnerId) || null,
    [proprietarios, selectedOwnerId]
  );

  const selectedDriver = useMemo(
    () => motoristas.find((m) => m.id === selectedDriverId) || null,
    [motoristas, selectedDriverId]
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6FA] dark:bg-[#07090E]">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Inicializando El Nathan Transportes...
        </div>
      </div>
    );
  }

  if (driverPendingSolicitacao && !sessionUnlocked && !driverSessionAccess) {
    const isRejected = driverPendingSolicitacao.status === 'recusado';
    return (
      <div className="relative flex min-h-screen flex-col justify-center bg-[#F4F6FA] dark:bg-[#07090E] px-4 py-12">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] p-8 shadow-2xl">
          <div className="flex items-center gap-3.5">
            <BrandEmblem />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                El Nathan Transportes
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Portal do Motorista — Cadastro
              </p>
            </div>
          </div>

          <div
            className={`mt-6 rounded-xl border p-4 ${
              isRejected
                ? 'border-red-500/35 bg-red-50/75 dark:bg-red-950/35'
                : 'border-blue-500/35 bg-blue-50/75 dark:bg-blue-950/25'
            }`}
          >
            <div className="flex items-start gap-3">
              {isRejected ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              ) : (
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
              )}
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isRejected ? 'Solicitação não aprovada' : 'Cadastro enviado — Aguardando liberação'}
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {isRejected
                    ? 'A central marcou esta solicitação como recusada. Entre em contato com a El Nathan Transportes para regularizar.'
                    : `Olá ${driverPendingSolicitacao.nomeCompleto}! Seu celular (${formatBrazilianPhone(driverPendingSolicitacao.telefoneDigits)}) já está registrado. Assim que a El Nathan Transportes aprovar, seus repasses aparecerão aqui automaticamente.`}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {!isRejected && (
              <button
                type="button"
                disabled={signingIn}
                onClick={handleCheckSolicitacaoStatus}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${signingIn ? 'animate-spin' : ''}`} />
                {signingIn ? 'Verificando...' : 'Verificar se já fui aprovado'}
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user || (!sessionUnlocked && !driverSessionAccess)) {
    return (
      <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[#F4F6FA] dark:bg-[#07090E] px-4 py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.08),transparent_58%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.18),transparent_58%)]"
        />

        <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white/90 dark:bg-[#0F1520]/90 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-xs backdrop-blur-xs transition-colors hover:bg-white dark:hover:bg-[#161E2E] whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-slate-700 dark:text-white" />
                <span>Tema Claro</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-slate-700" />
                <span>Tema Escuro</span>
              </>
            )}
          </button>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-md rounded-2xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] p-8 shadow-2xl dark:shadow-black/70">
          <div className="flex items-center gap-3.5">
            <BrandEmblem />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                El Nathan Transportes
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loginPortalTab === 'admin'
                  ? 'Gestão Documental de Frota e Financeiro'
                  : 'Portal do Motorista — Repasses e Finanças'}
              </p>
            </div>
          </div>

          {/* Switcher Administração vs Portal do Motorista */}
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#07090E] p-1">
            <button
              type="button"
              onClick={() => {
                setLoginPortalTab('admin');
                setAuthError('');
                setAuthSuccessNotice('');
                setNeedsProviderSetup(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                loginPortalTab === 'admin'
                  ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Administração</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginPortalTab('motorista');
                setAuthError('');
                setAuthSuccessNotice('');
                setNeedsProviderSetup(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                loginPortalTab === 'motorista'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              <span>Portal do Motorista</span>
            </button>
          </div>

          <div className="mt-5 space-y-2 border-t border-slate-200/80 dark:border-white/[0.07] pt-5">
            <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {loginPortalTab === 'admin' ? (
                <>
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <p>
                    Área restrita da transportadora. Informe a senha de acesso para consultar e
                    gerenciar cadastros, rotas e lucro.
                  </p>
                </>
              ) : driverAuthView === 'register' ? (
                <>
                  <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <p>
                    Crie seu acesso com <strong>celular e senha</strong>. Se seu CPF e telefone já estiverem cadastrados na El Nathan, a entrada é liberada na hora.
                  </p>
                </>
              ) : driverAuthView === 'forgot' ? (
                <>
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <p>
                    Confirme seu <strong>celular cadastrado</strong> e seu <strong>CPF</strong> para receber uma nova senha no celular cadastrado.
                  </p>
                </>
              ) : (
                <>
                  <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <p>
                    Entre com seu <strong>telefone (com DDD) e senha</strong> para acompanhar seus repasses e finanças pessoais.
                  </p>
                </>
              )}
            </div>
          </div>

          {authSuccessNotice && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/45 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p>{authSuccessNotice}</p>
            </div>
          )}

          {authError && (
            <div className="mt-4 space-y-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              <p>{authError}</p>
              {needsProviderSetup && (
                <p className="text-[11px] leading-relaxed text-red-800 dark:text-red-200">
                  Acesse{' '}
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    Firebase Authentication &gt; Sign-in method
                  </a>
                  , ative <strong>E-mail/senha</strong> e tente entrar novamente.
                </p>
              )}
            </div>
          )}

          {loginPortalTab === 'admin' ? (
            <form onSubmit={handlePasswordLogin} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="access-password"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Senha de acesso
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="access-password"
                    type={showPassword ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="current-password"
                    autoFocus
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Digite a senha"
                    className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] py-2.5 pl-9 pr-10 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-white"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={signingIn || !passwordInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-500 disabled:opacity-50"
              >
                {signingIn ? 'Verificando...' : 'Entrar no Sistema'}
              </button>
            </form>
          ) : driverAuthView === 'login' ? (
            <form onSubmit={handleDriverLogin} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="driver-login"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Celular com DDD (ou CPF/usuário)
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="driver-login"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    required
                    value={driverLoginInput}
                    onChange={(e) => setDriverLoginInput(e.target.value)}
                    placeholder="Ex.: (11) 99999-8888"
                    className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="driver-password"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Senha
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setDriverAuthView('forgot');
                      setAuthError('');
                      setAuthSuccessNotice('');
                    }}
                    className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="driver-password"
                    type={showDriverPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={driverPasswordInput}
                    onChange={(e) => setDriverPasswordInput(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] py-2.5 pl-9 pr-10 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDriverPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-white"
                    aria-label={showDriverPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showDriverPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={signingIn || !driverLoginInput.trim() || !driverPasswordInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-emerald-600/25 transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                {signingIn ? 'Entrando...' : 'Entrar no Meu Portal'}
              </button>

              <div className="border-t border-slate-200/80 dark:border-white/[0.07] pt-3 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setDriverAuthView('register');
                    setAuthError('');
                    setAuthSuccessNotice('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Primeiro acesso? Fazer meu cadastro
                </button>
              </div>
            </form>
          ) : driverAuthView === 'register' ? (
            <form onSubmit={handleDriverRegister} className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (regStep === 2) {
                      setRegStep(1);
                      setAuthError('');
                    } else {
                      setDriverAuthView('login');
                      setAuthError('');
                      setAuthSuccessNotice('');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {regStep === 2 ? 'Voltar para Etapa 1' : 'Voltar para o login'}
                </button>
                <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  Etapa {regStep} de 2
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div
                  className={`h-1 rounded-full ${
                    regStep >= 1 ? 'bg-blue-600' : 'bg-slate-200 dark:bg-white/10'
                  }`}
                />
                <div
                  className={`h-1 rounded-full ${
                    regStep >= 2 ? 'bg-blue-600' : 'bg-slate-200 dark:bg-white/10'
                  }`}
                />
              </div>

              {regStep === 1 ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nome Completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={regNome}
                      onChange={(e) => setRegNome(e.target.value)}
                      placeholder="Seu nome completo"
                      className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Celular / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        value={regTelefone}
                        onChange={(e) => setRegTelefone(formatPhoneMask(e.target.value))}
                        placeholder="(11) 99999-8888"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        CPF *
                      </label>
                      <input
                        type="text"
                        required
                        value={regCpf}
                        onChange={(e) => setRegCpf(formatCpfMask(e.target.value))}
                        placeholder="000.000.000-00"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      {normalizeDigitsOnly(regCpf).length === 11 && (
                        <p
                          className={`mt-1 text-[11px] font-medium ${
                            isValidBrazilianCpf(regCpf)
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {isValidBrazilianCpf(regCpf) ? 'CPF válido' : 'CPF inválido'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Nº da CNH (opcional)
                      </label>
                      <input
                        type="text"
                        value={regCnh}
                        onChange={(e) => setRegCnh(normalizeDigitsOnly(e.target.value).slice(0, 15))}
                        placeholder="Número da CNH"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        E-mail (opcional)
                      </label>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="seuemail@exemplo.com"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Criar Senha *
                      </label>
                      <div className="relative">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Mín. 6 dígitos"
                          className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] py-2 pl-3 pr-9 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((p) => !p)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                        >
                          {showRegPassword ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Confirmar Senha *
                      </label>
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Repita a senha"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAdvanceRegisterStep1}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-500"
                  >
                    Próximo: Veículo, PIX e Documentos
                  </button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Placa do Veículo (opcional)
                      </label>
                      <input
                        type="text"
                        value={regPlaca}
                        onChange={(e) => setRegPlaca(formatPlateMask(e.target.value))}
                        placeholder="ABC1D23"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 font-mono text-sm uppercase text-slate-900 dark:text-white placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Tipo de Veículo
                      </label>
                      <select
                        value={regTipoVeiculo}
                        onChange={(e) => setRegTipoVeiculo(e.target.value as TipoVeiculo)}
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      >
                        <option value="">Selecionar</option>
                        <option value="Van">Van</option>
                        <option value="HR">HR</option>
                        <option value="VUC">VUC</option>
                        <option value="Médio">Médio</option>
                      </select>
                    </div>
                  </div>

                  {/* PIX */}
                  <div className="space-y-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Chave PIX para Repasses (opcional)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRegChavePix(regCpf)}
                          className="rounded border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          Usar CPF
                        </button>
                        <button
                          type="button"
                          onClick={() => setRegChavePix(regTelefone)}
                          className="rounded border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          Usar Celular
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={regChavePix}
                      onChange={(e) => setRegChavePix(e.target.value)}
                      placeholder="Chave PIX (CPF, celular, e-mail ou aleatória)"
                      className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={regBancoNome}
                        onChange={(e) => setRegBancoNome(e.target.value)}
                        placeholder="Banco (ex.: Nubank, Itaú)"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={regPixTitular}
                        onChange={(e) => setRegPixTitular(e.target.value)}
                        placeholder="Titular da conta"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Endereço e Emergência */}
                  <div className="space-y-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-3">
                    <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Endereço & Contato de Emergência (opcional)
                    </span>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={regCep}
                          onChange={(e) => {
                            const masked = formatCepMask(e.target.value);
                            setRegCep(masked);
                            if (normalizeDigitsOnly(masked).length === 8) {
                              void handleRegLookupCep(masked);
                            }
                          }}
                          placeholder="CEP"
                          className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
                        />
                        {regCepLoading && (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />
                        )}
                      </div>
                      <input
                        type="text"
                        value={regEndereco}
                        onChange={(e) => setRegEndereco(e.target.value)}
                        placeholder="Endereço completo"
                        className="sm:col-span-2 w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={regCidadeUf}
                        onChange={(e) => setRegCidadeUf(e.target.value)}
                        placeholder="Cidade/UF"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={regEmergenciaNome}
                        onChange={(e) => setRegEmergenciaNome(e.target.value)}
                        placeholder="Nome emergência"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="tel"
                        value={regEmergenciaTel}
                        onChange={(e) => setRegEmergenciaTel(formatPhoneMask(e.target.value))}
                        placeholder="Tel. emergência"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Documentos CNH / CRLV */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="flex cursor-pointer flex-col gap-1 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.15] bg-slate-50/70 dark:bg-[#0B0F17] p-2.5 text-xs hover:border-blue-500">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        Foto/PDF da CNH (opcional)
                      </span>
                      <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {regCnhFile ? regCnhFile.name : 'Toque para anexar arquivo'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg,image/webp"
                        onChange={(e) => setRegCnhFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                    <label className="flex cursor-pointer flex-col gap-1 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.15] bg-slate-50/70 dark:bg-[#0B0F17] p-2.5 text-xs hover:border-blue-500">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        Foto/PDF do CRLV (opcional)
                      </span>
                      <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {regCrlvFile ? regCrlvFile.name : 'Toque para anexar arquivo'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg,image/webp"
                        onChange={(e) => setRegCrlvFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={signingIn}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-emerald-600/25 transition-colors hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {signingIn ? 'Cadastrando...' : 'Concluir Cadastro e Entrar'}
                  </button>
                </>
              )}
            </form>
          ) : (
            <form onSubmit={handleDriverForgotPassword} className="mt-4 space-y-4">
              <button
                type="button"
                onClick={() => {
                  setDriverAuthView('login');
                  setAuthError('');
                  setAuthSuccessNotice('');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar para o login
              </button>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Celular Cadastrado (com DDD) *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    type="tel"
                    required
                    autoFocus
                    value={forgotTelefone}
                    onChange={(e) => setForgotTelefone(e.target.value)}
                    placeholder="(11) 99999-8888"
                    className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] py-2.5 pl-9 pr-3 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  CPF Cadastrado (para confirmar identidade) *
                </label>
                <input
                  type="text"
                  required
                  value={forgotCpf}
                  onChange={(e) => setForgotCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2.5 font-mono text-sm text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={signingIn || !forgotTelefone.trim() || !forgotCpf.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-500 disabled:opacity-50"
              >
                {signingIn ? 'Validando...' : 'Solicitar Nova Senha no Celular'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (driverSessionAccess) {
    return (
      <>
        {toast && (
          <div className="fixed bottom-4 right-4 z-[60] max-w-sm">
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs shadow-lg backdrop-blur-md ${
                toast.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-50/95 dark:bg-emerald-950/95 text-emerald-800 dark:text-emerald-200'
                  : 'border-red-500/40 bg-red-50/95 dark:bg-red-950/95 text-red-800 dark:text-red-200'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                {toast.text}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="rounded p-0.5 text-current opacity-70 hover:opacity-100"
                aria-label="Fechar aviso"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        <DriverPortalView
          mode="driver"
          access={driverSessionAccess}
          extratos={driverExtratos}
          financas={driverFinancas}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLogout={handleLogout}
          onToast={showToast}
        />
      </>
    );
  }

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'painel', label: 'Painel Geral', icon: LayoutDashboard },
    { id: 'motoristas', label: 'Motoristas', icon: Users, count: motoristas.length },
    { id: 'veiculos', label: 'Veículos', icon: Truck, count: veiculos.length },
    { id: 'proprietarios', label: 'Proprietários', icon: Building2, count: proprietarios.length },
    {
      id: 'documentos',
      label: 'Documentação',
      icon: FileCheck2,
      count: documentos.length > 0 ? documentos.length : undefined,
    },
    {
      id: 'financeiro',
      label: 'Financeiro',
      icon: Wallet,
      count: lancamentos.length > 0 ? lancamentos.length : undefined,
    },
    {
      id: 'fretes',
      label: 'Rotas & Diárias',
      icon: Route,
      count:
        diasTrabalhados.length > 0
          ? diasTrabalhados.length
          : fretes.length > 0
            ? fretes.length
            : undefined,
    },
    {
      id: 'portal_motoristas',
      label: 'Portal Motoristas',
      icon: KeyRound,
      count:
        motoristaRecuperacoes.filter((r) => r.status === 'pendente').length +
          motoristaSolicitacoes.filter((s) => s.status === 'pendente').length ||
        motoristaAcessos.filter((a) => a.ativo).length ||
        undefined,
    },
  ];

  const sectionTitles: Record<NavSection, string> = {
    painel: 'Painel Geral da Frota',
    motoristas: 'Cadastro de Motoristas',
    veiculos: 'Cadastro de Veículos',
    proprietarios: 'Proprietários e Vínculos',
    documentos: 'Documentação e Vencimentos',
    financeiro: 'Financeiro e Categorias',
    fretes: 'Rotas e Dias Trabalhados',
    portal_motoristas: 'Portal do Motorista — Acessos e Repasses',
  };

  async function handleExportExcel() {
    try {
      await exportFleetToExcel(
        motoristas,
        veiculos,
        proprietarios,
        documentos,
        pendencias,
        lancamentos,
        fretes,
        diasTrabalhados
      );
      showToast('success', 'Planilha Excel exportada com os cadastros atualizados.');
    } catch (err) {
      showToast('error', extractFriendlyErrorMessage(err, 'Erro ao exportar planilha Excel.'));
    }
  }

  async function safeAction(fn: () => Promise<void>, successMessage?: string) {
    try {
      await fn();
      if (successMessage) {
        showToast('success', successMessage);
      }
    } catch (err) {
      showToast('error', extractFriendlyErrorMessage(err, 'Erro ao atualizar registro.'));
    }
  }

  function requestDeleteMotorista(m: Motorista) {
    const linkedVeiCount = veiculos.filter((v) => v.motoristaId === m.id).length;
    const hasPortalAccess = motoristaAcessos.some((a) => a.motoristaId === m.id);
    const warnings: string[] = [];
    if (linkedVeiCount > 0) {
      warnings.push(
        `Está vinculado como principal em ${linkedVeiCount} veículo(s), que serão desvinculados automaticamente.`
      );
    }
    if (hasPortalAccess) {
      warnings.push(
        'O acesso individual deste motorista ao Portal do Motorista também será encerrado.'
      );
    }
    setDeleteTarget({
      type: 'motorista',
      id: m.id,
      title: `o motorista "${m.nomeCompleto}"`,
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
    });
  }

  function requestDeleteVeiculo(v: Veiculo) {
    setDeleteTarget({
      type: 'veiculo',
      id: v.id,
      title: `o veículo "${v.placa}"`,
    });
  }

  function requestDeleteProprietario(p: Proprietario) {
    const linkedMotCount = motoristas.filter((m) => m.proprietarioId === p.id).length;
    const linkedVeiCount = veiculos.filter((v) => v.proprietarioId === p.id).length;
    const warningParts: string[] = [];
    if (linkedMotCount > 0) warningParts.push(`${linkedMotCount} motorista(s)`);
    if (linkedVeiCount > 0) warningParts.push(`${linkedVeiCount} veículo(s)`);
    setDeleteTarget({
      type: 'proprietario',
      id: p.id,
      title: `o proprietário "${p.nomeCompleto}"`,
      warning:
        warningParts.length > 0
          ? `Este proprietário possui ${warningParts.join(' e ')} vinculados. Os vínculos serão removidos automaticamente.`
          : undefined,
    });
  }

  async function confirmDeleteAction() {
    if (!deleteTarget) return;
    setDeletingBusy(true);
    try {
      if (deleteTarget.type === 'motorista') {
        const targetMot = motoristas.find((m) => m.id === deleteTarget.id);
        const targetAccess =
          motoristaAcessos.find((a) => a.motoristaId === deleteTarget.id) || null;
        const linkedVeiculos = veiculos.filter((v) => v.motoristaId === deleteTarget.id);
        if (targetMot) {
          await cleanupDriverPortalOnDelete(targetMot, targetAccess);
        }
        await deleteMotoristaCascade(
          deleteTarget.id,
          linkedVeiculos,
          new Set(proprietarios.map((p) => p.id))
        );
        if (selectedDriverId === deleteTarget.id) {
          setSelectedDriverId(null);
        }
        if (editingEntity?.type === 'motorista' && editingEntity.data.id === deleteTarget.id) {
          setEditingEntity(null);
        }
        showToast('success', 'Cadastro de motorista excluído.');
      } else if (deleteTarget.type === 'veiculo') {
        await deleteVeiculo(deleteTarget.id);
        if (editingEntity?.type === 'veiculo' && editingEntity.data.id === deleteTarget.id) {
          setEditingEntity(null);
        }
        showToast('success', 'Cadastro de veículo excluído.');
      } else if (deleteTarget.type === 'proprietario') {
        const linkedMotoristas = motoristas.filter((m) => m.proprietarioId === deleteTarget.id);
        const linkedVeiculos = veiculos.filter((v) => v.proprietarioId === deleteTarget.id);
        await deleteProprietarioCascade(deleteTarget.id, linkedMotoristas, linkedVeiculos);
        if (selectedOwnerId === deleteTarget.id) {
          setSelectedOwnerId(null);
        }
        if (editingEntity?.type === 'proprietario' && editingEntity.data.id === deleteTarget.id) {
          setEditingEntity(null);
        }
        showToast('success', 'Cadastro de proprietário excluído.');
      } else {
        const docToDelete = documentos.find((d) => d.id === deleteTarget.id);
        await deleteFleetDocumentFile(docToDelete?.storagePath);
        await deleteDocumento(deleteTarget.id);
        showToast('success', 'Registro de documento excluído.');
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast('error', extractFriendlyErrorMessage(err, 'Erro ao excluir registro.'));
    } finally {
      setDeletingBusy(false);
    }
  }

  const selectFilterCls =
    'rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none';

  const inlineSelectCls =
    'w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-xs text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-white/[0.12] hover:bg-white dark:hover:bg-[#0B0F17] focus:border-blue-500 focus:bg-white dark:focus:bg-[#0B0F17] focus:outline-none';

  const statusSelectCls =
    'rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none';

  const primaryNav = navItems.slice(0, 5);
  const secondaryNav = navItems.slice(5);

  const renderNavButton = (item: (typeof navItems)[number]) => {
    const Icon = item.icon;
    const active = activeSection === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveSection(item.id);
          setMobileNavOpen(false);
        }}
        className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
          active
            ? 'bg-blue-600 text-white shadow-xs shadow-blue-600/20'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/90 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2.5">
          <Icon className="h-4 w-4 shrink-0" />
          <span>{item.label}</span>
        </span>
        {item.count !== undefined && (
          <span
            className={`font-mono text-[11px] tabular-nums ${
              active ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F4F6FA] dark:bg-[#07090E] text-slate-900 dark:text-slate-100">
      {/* Categories Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Collapsible Categories Drawer (opens from top-right 3-bars button) */}
      <aside
        aria-label="Menu de categorias"
        className={`fixed inset-y-0 right-0 z-50 flex w-[275px] flex-col border-l border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17] text-slate-800 dark:text-slate-100 shadow-2xl transition-transform duration-200 ease-out ${
          mobileNavOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandEmblem />
            <div className="min-w-0">
              <span className="block truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                El Nathan Transportes
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Categorias do Sistema
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white"
            aria-label="Fechar categorias"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Operação Documental
            </p>
            {primaryNav.map(renderNavButton)}
          </div>

          <div className="space-y-1 border-t border-slate-200/70 dark:border-white/[0.06] pt-4">
            <p className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Financeiro, Rotas e Portal
            </p>
            {secondaryNav.map(renderNavButton)}
          </div>
        </nav>

        {/* Theme Switcher & Operator Footer */}
        <div className="space-y-3 border-t border-slate-200/80 dark:border-white/[0.07] p-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#07090E] p-1">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-[#161E2E] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Moon className="h-3 w-3" />
              <span>Escuro</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sun className="h-3 w-3" />
              <span>Claro</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/75 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-900 dark:text-white">
                {user.displayName || 'Operador Autorizado'}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user.email || 'Sessão ativa'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sair do sistema"
              className="rounded-md p-1.5 text-slate-400 dark:text-slate-400 transition-colors hover:bg-slate-200/70 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white"
              aria-label="Sair"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area (100% width for maximum spreadsheet visibility) */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-[#07090E]/90 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <BrandEmblem />
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <span className="hidden sm:inline font-medium text-slate-600 dark:text-slate-300">
                El Nathan Transportes
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
                /
              </span>
              <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {sectionTitles[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2 sm:gap-2.5">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome, placa, CPF, CNH, telefone..."
                className="w-full rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0F1520] py-1.5 pl-8.5 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:bg-white dark:focus:bg-[#0B0F17] focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exportar Excel</span>
            </button>

            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs shadow-blue-600/20 transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Enviar Documento</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Abrir categorias"
              aria-expanded={mobileNavOpen}
              title="Categorias do sistema"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mobileNavOpen
                  ? 'border-blue-500 bg-blue-600 text-white shadow-xs'
                  : 'border-slate-300/90 dark:border-white/[0.12] bg-white dark:bg-[#0F1520] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Menu className="h-4 w-4" />
              <span className="hidden xl:inline">Categorias</span>
            </button>
          </div>
        </header>

        <main className="flex-1 space-y-6 p-4 sm:p-6">
          {dataError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
              Erro ao carregar dados: {dataError}
            </div>
          )}

          {/* PAINEL GERAL */}
          {activeSection === 'painel' && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveSection('motoristas')}
                  className="group rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5 text-left transition-colors hover:border-blue-500/40 dark:hover:border-blue-400/35"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Motoristas Cadastrados
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      <Users className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {loadingData ? '—' : kpis.totalMotoristas}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {kpis.motAprovados} aprovados · {kpis.motEmAnalise} em análise
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('veiculos')}
                  className="group rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5 text-left transition-colors hover:border-emerald-500/40 dark:hover:border-emerald-400/35"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Veículos Disponíveis
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <Truck className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {loadingData ? '—' : kpis.veiDisponiveis}
                    <span className="text-sm font-normal text-slate-400 dark:text-slate-500">
                      {' '}
                      / {kpis.totalVeiculos}
                    </span>
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                    Frota regularizada e com CRLV em dia
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('fretes')}
                  className="group rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5 text-left transition-colors hover:border-emerald-500/40 dark:hover:border-emerald-400/35"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Dias Trabalhados (Mês)
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <CalendarDays className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {loadingData ? '—' : kpis.diasTrabalhadosMes}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {kpis.motoristasAtivosMes} motorista(s) · {formatBrl(kpis.totalDiariasMes)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('proprietarios')}
                  className="group rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5 text-left transition-colors hover:border-blue-500/40 dark:hover:border-blue-400/35"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Proprietários e Arquivos
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300">
                      <Building2 className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {loadingData ? '—' : kpis.totalProprietarios}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {documentos.length} documento(s) · {kpis.totalVencimentos} vencimento(s)
                  </p>
                </button>
              </div>

              {/* Operational Split */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                {/* Left Column: Recent Worked Days + Expiration Monitor */}
                <div className="space-y-6 xl:col-span-2">
                  <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520]">
                    <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-5 py-4">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Rotas e Dias Trabalhados Recentes
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Acompanhamento direto da escala diária dos motoristas da frota
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('fretes')}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
                      >
                        Abrir Rotas
                      </button>
                    </div>

                    {loadingData ? (
                      <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                        Carregando registros...
                      </div>
                    ) : diasTrabalhados.length === 0 ? (
                      <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                        <CalendarDays className="mb-2.5 h-7 w-7 text-blue-600 dark:text-blue-400" />
                        <p className="text-sm font-medium text-slate-800 dark:text-white">
                          Nenhum dia trabalhado lançado ainda
                        </p>
                        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                          Acesse a aba Rotas & Diárias para registrar todos os dias trabalhados de cada motorista na folha mensal.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveSection('fretes')}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                        >
                          <CalendarDays className="h-3.5 w-3.5" />
                          Lançar Dias Trabalhados
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                        {diasTrabalhados.slice(0, 6).map((d) => {
                          const driver = motMap.get(d.motoristaId);
                          return (
                            <div
                              key={d.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {formatDatePtBr(d.data)}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                    ·
                                  </span>
                                  <span className="truncate font-medium text-slate-900 dark:text-white">
                                    {driver?.nomeCompleto || 'Motorista'}
                                  </span>
                                  {d.placa && (
                                    <span className="rounded bg-slate-100 dark:bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                                      {d.placa}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-slate-500 dark:text-slate-400">
                                  {d.rota || 'Rota padrão'} · {TURNO_TRABALHO_LABELS[d.turno]}
                                </p>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                                  {d.valorDiaria ? formatBrl(d.valorDiaria) : '—'}
                                </span>
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                    d.status === 'trabalhado'
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : d.status === 'falta'
                                        ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                        : 'bg-slate-200/80 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {STATUS_DIA_LABELS[d.status]}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {filteredPendencias.length > 0 && (
                    <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520]">
                      <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-5 py-3.5">
                        <div>
                          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                            Controle de Vencimentos (CNH / CRLV)
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Apenas documentos com data vencida ou vencimento nos próximos 30 dias
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSection('documentos');
                            setPendenciaTab('vencimentos');
                          }}
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                        >
                          Ver todos
                        </button>
                      </div>
                      <div className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                        {filteredPendencias.slice(0, 5).map((pen) => (
                          <div
                            key={pen.id}
                            className="flex items-center justify-between gap-4 px-5 py-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-semibold ${
                                    pen.categoria === 'vencido'
                                      ? 'text-red-700 dark:text-red-400'
                                      : 'text-slate-800 dark:text-white'
                                  }`}
                                >
                                  {pen.categoria === 'vencido' ? 'Vencido' : 'A Vencer'}
                                </span>
                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                  ·
                                </span>
                                <span className="truncate font-medium text-slate-900 dark:text-white">
                                  {pen.entidadeTitulo}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-slate-500 dark:text-slate-400">
                                {pen.descricao}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Fleet Breakdown & Quick Actions */}
                <div className="space-y-6">
                  <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Frota por Tipo de Veículo
                    </h2>
                    <div className="mt-4 space-y-3.5 text-xs">
                      {(['Van', 'HR', 'VUC', 'Médio'] as const).map((tipo) => {
                        const count = veiculos.filter((v) => v.tipoVeiculo === tipo).length;
                        const aprov = veiculos.filter(
                          (v) => v.tipoVeiculo === tipo && v.situacaoCadastral === 'aprovado'
                        ).length;
                        const pct =
                          veiculos.length > 0 ? Math.round((count / veiculos.length) * 100) : 0;
                        return (
                          <div key={tipo} className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {tipo}
                              </span>
                              <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                                {count}{' '}
                                <span className="text-slate-400 dark:text-slate-500">
                                  ({aprov} aprov.)
                                </span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]">
                              <div
                                className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex items-center justify-between border-t border-slate-100 dark:border-white/[0.06] pt-3">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          Sem categoria
                        </span>
                        <span className="font-mono tabular-nums text-slate-800 dark:text-white">
                          {veiculos.filter((v) => !v.tipoVeiculo).length}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Ações Rápidas
                    </h2>
                    <div className="mt-3 grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveSection('fretes')}
                        className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-500/15"
                      >
                        <span>Lançar Dias Trabalhados (Rotas)</span>
                        <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setUploadModalOpen(true)}
                        className="flex items-center justify-between rounded-lg border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-xs font-medium text-blue-700 dark:text-blue-300 transition-colors hover:bg-blue-500/15"
                      >
                        <span>Enviar PDF ou Imagem (Extração)</span>
                        <Upload className="h-3.5 w-3.5 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualModalMode('motorista')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                      >
                        <span>Novo Motorista</span>
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualModalMode('veiculo')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                      >
                        <span>Novo Veículo</span>
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualModalMode('proprietario')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                      >
                        <span>Novo Proprietário</span>
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MOTORISTAS TABLE */}
          {activeSection === 'motoristas' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-white/[0.03] p-1">
                  {SITUACAO_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSituacaoFilter(opt.value)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        situacaoFilter === opt.value
                          ? opt.value === 'aprovado'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : opt.value === 'declinio'
                              ? 'bg-red-600 text-white shadow-xs'
                              : 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[230px] flex-1 sm:w-64 sm:flex-none">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar nome, placa, CPF, CNH..."
                      aria-label="Buscar motoristas por nome, placa, CPF, CNH ou telefone"
                      className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] py-1.5 pl-8 pr-3 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={tipoVeiculoFilter}
                    onChange={(e) =>
                      setTipoVeiculoFilter(e.target.value as 'todos' | TipoVeiculo)
                    }
                    aria-label="Filtrar por tipo de veículo"
                    className={selectFilterCls}
                  >
                    {TIPO_VEICULO_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={proprietarioFilter}
                    onChange={(e) => setProprietarioFilter(e.target.value)}
                    aria-label="Filtrar por proprietário"
                    className={selectFilterCls}
                  >
                    <option value="todos">Todos os Proprietários</option>
                    {proprietarios.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nomeCompleto}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setImportDriversOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Importar Planilha
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualModalMode('motorista')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Novo Motorista
                  </button>
                </div>
              </div>

              <ScrollableTableCard header="Planilha editável: clique em qualquer campo para editar diretamente. O tipo de veículo fica logo abaixo do nome.">
                <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        <th className="sticky left-0 z-10 min-w-[205px] border-r border-slate-200/80 dark:border-white/[0.07] bg-slate-50 dark:bg-[#111827] px-3.5 py-3">
                          Nome / Veículo
                        </th>
                        <th className="px-3.5 py-3">CPF</th>
                        <th className="px-3.5 py-3">CNH</th>
                        <th className="px-3.5 py-3">Telefone</th>
                        <th className="px-3.5 py-3">Placa</th>
                        <th className="px-3.5 py-3">Chave PIX</th>
                        <th className="px-3.5 py-3">Rota Padrão</th>
                        <th className="px-3.5 py-3">KM</th>
                        <th className="px-3.5 py-3">Diária Padrão</th>
                        <th className="px-3.5 py-3">Proprietário</th>
                        <th className="px-3.5 py-3">Situação</th>
                        <th className="px-3.5 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                      {filteredMotoristas.length === 0 ? (
                        <tr>
                          <td
                            colSpan={12}
                            className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            Nenhum motorista encontrado para os filtros aplicados.
                          </td>
                        </tr>
                      ) : (
                        filteredMotoristas.map((m) => {
                          const isApproved = m.situacaoCadastral === 'aprovado';
                          const isDeclined = m.situacaoCadastral === 'declinio';
                          const cellTone = isApproved ? 'emerald' : isDeclined ? 'red' : 'default';
                          const linkedVehiclePlate = motPlateByVehicleMap.get(m.id) || '';
                          const safeOwnerId =
                            m.proprietarioId && propMap.has(m.proprietarioId) ? m.proprietarioId : '';
                          const saveMotPatch = (
                            patch: Parameters<typeof updateMotorista>[2],
                            msg: string
                          ) =>
                            safeAction(
                              () =>
                                updateMotorista(m.id, m, {
                                  ...(patch.proprietarioId === undefined &&
                                  m.proprietarioId !== safeOwnerId
                                    ? { proprietarioId: '' }
                                    : {}),
                                  ...patch,
                                }),
                              msg
                            );
                          return (
                            <tr
                              key={m.id}
                              className={`transition-colors ${
                                isApproved
                                  ? 'bg-emerald-50/85 dark:bg-emerald-950/35 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55'
                                  : isDeclined
                                    ? 'bg-red-50/85 dark:bg-red-950/35 hover:bg-red-100/70 dark:hover:bg-red-950/55'
                                    : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.025]'
                              }`}
                            >
                              <td
                                className={`sticky left-0 z-10 min-w-[205px] border-r border-slate-200/80 dark:border-white/[0.07] px-2.5 py-2 ${
                                  isApproved
                                    ? 'bg-emerald-50 dark:bg-[#0D211B]'
                                    : isDeclined
                                      ? 'bg-red-50 dark:bg-[#240D12]'
                                      : 'bg-white dark:bg-[#0F1520]'
                                }`}
                              >
                                <EditableCell
                                  value={m.nomeCompleto}
                                  tone={cellTone}
                                  onError={(err) =>
                                    showToast(
                                      'error',
                                      err instanceof Error ? err.message : 'Erro ao salvar nome.'
                                    )
                                  }
                                  onSave={async (val) => {
                                    await saveMotPatch(
                                      { nomeCompleto: val },
                                      'Nome do motorista atualizado.'
                                    );
                                  }}
                                />
                                <div className="mt-1 px-1">
                                  <select
                                    value={m.tipoVeiculo || ''}
                                    aria-label={`Tipo de veículo de ${m.nomeCompleto}`}
                                    onChange={async (e) => {
                                      await saveMotPatch(
                                        { tipoVeiculo: e.target.value as TipoVeiculo },
                                        'Tipo de veículo do motorista atualizado.'
                                      );
                                    }}
                                    className={`w-full rounded-md border px-2 py-0.5 text-[11px] font-medium focus:outline-none ${
                                      isApproved
                                        ? 'border-emerald-300/70 dark:border-emerald-800/70 bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 focus:border-emerald-500'
                                        : isDeclined
                                          ? 'border-red-300/70 dark:border-red-800/70 bg-red-100/70 dark:bg-red-950/60 text-red-800 dark:text-red-300 focus:border-red-500'
                                          : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 focus:border-blue-500'
                                    }`}
                                  >
                                    <option value="">
                                      {motTipoByVehicleMap.get(m.id)
                                        ? `Veículo: ${motTipoByVehicleMap.get(m.id)} (frota)`
                                        : 'Tipo de veículo: Sem categoria'}
                                    </option>
                                    <option value="Van">Veículo: Van</option>
                                    <option value="HR">Veículo: HR</option>
                                    <option value="VUC">Veículo: VUC</option>
                                    <option value="Médio">Veículo: Médio</option>
                                  </select>
                                </div>
                                {(() => {
                                  const statusHint = driverRowStatusMap.get(m.id);
                                  if (!statusHint) return null;
                                  const issues: string[] = [];
                                  if (statusHint.invalidCpf) issues.push('CPF inválido');
                                  if (statusHint.missingCnh && statusHint.missingCrlv) {
                                    issues.push('Falta CNH e CRLV');
                                  } else if (statusHint.missingCnh) {
                                    issues.push('Falta CNH');
                                  } else if (statusHint.missingCrlv) {
                                    issues.push('Falta CRLV');
                                  }
                                  const hasCritical = issues.length > 0;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedDriverId(m.id)}
                                      title="Abrir Ficha do Motorista para conferir documentação e PIX"
                                      className={`mt-1 inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5 text-left text-[10px] font-medium transition-opacity hover:opacity-80 ${
                                        hasCritical
                                          ? 'text-red-700 dark:text-red-400'
                                          : statusHint.missingPix
                                            ? 'text-slate-500 dark:text-slate-400'
                                            : isApproved
                                              ? 'text-emerald-700/85 dark:text-emerald-300/85'
                                              : 'text-emerald-700 dark:text-emerald-400'
                                      }`}
                                    >
                                      {hasCritical ? (
                                        <>
                                          <AlertTriangle className="h-3 w-3 shrink-0" />
                                          <span className="truncate">
                                            {issues.join(' · ')}
                                            {statusHint.missingPix ? ' · Sem PIX' : ''}
                                          </span>
                                        </>
                                      ) : statusHint.missingPix ? (
                                        <span className="truncate">Docs OK · Sem PIX</span>
                                      ) : (
                                        <>
                                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                                          <span className="truncate">Docs e PIX OK</span>
                                        </>
                                      )}
                                    </button>
                                  );
                                })()}
                                {m.observacoes && (
                                  <span
                                    className={`mt-0.5 block max-w-[220px] truncate px-2 text-[10px] ${
                                      isApproved
                                        ? 'text-emerald-700/80 dark:text-emerald-400/80'
                                        : isDeclined
                                          ? 'text-red-700/80 dark:text-red-400/80'
                                          : 'text-slate-400 dark:text-slate-500'
                                    }`}
                                  >
                                    Obs.: {m.observacoes}
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 min-w-[130px]">
                                <EditableCell
                                  value={m.cpf}
                                  mono
                                  tone={cellTone}
                                  onSave={async (val) => {
                                    await saveMotPatch({ cpf: val }, 'CPF atualizado.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[120px]">
                                <EditableCell
                                  value={m.cnh}
                                  mono
                                  tone={cellTone}
                                  onSave={async (val) => {
                                    await saveMotPatch({ cnh: val }, 'CNH atualizada.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[130px]">
                                <EditableCell
                                  value={m.telefone}
                                  tone={cellTone}
                                  onSave={async (val) => {
                                    await saveMotPatch({ telefone: val }, 'Telefone atualizado.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[115px]">
                                <EditableCell
                                  value={m.placa || linkedVehiclePlate}
                                  mono
                                  tone={cellTone}
                                  placeholder="Placa"
                                  onSave={async (val) => {
                                    await saveMotPatch(
                                      { placa: formatPlateMask(val) },
                                      'Placa do motorista atualizada.'
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[165px]">
                                <div className="flex items-center gap-1">
                                  <div className="min-w-0 flex-1">
                                    <EditableCell
                                      value={m.chavePix || ''}
                                      mono
                                      tone={cellTone}
                                      placeholder="Chave PIX"
                                      onSave={async (val) => {
                                        await saveMotPatch(
                                          { chavePix: val },
                                          'Chave PIX atualizada.'
                                        );
                                      }}
                                    />
                                  </div>
                                  {m.chavePix && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await navigator.clipboard.writeText(m.chavePix || '');
                                          setCopiedPixDriverId(m.id);
                                          showToast('success', `PIX de ${m.nomeCompleto} copiado.`);
                                          setTimeout(() => {
                                            setCopiedPixDriverId((cur) =>
                                              cur === m.id ? null : cur
                                            );
                                          }, 2000);
                                        } catch {
                                          showToast('error', 'Não foi possível copiar a chave PIX.');
                                        }
                                      }}
                                      className="rounded p-1 text-slate-400 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                                      title="Copiar Chave PIX"
                                      aria-label={`Copiar chave PIX de ${m.nomeCompleto}`}
                                    >
                                      {copiedPixDriverId === m.id ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-2.5 py-2 min-w-[155px]">
                                <EditableCell
                                  value={m.rotaPadrao || ''}
                                  tone={cellTone}
                                  placeholder="Definir rota"
                                  onSave={async (val) => {
                                    await saveMotPatch(
                                      { rotaPadrao: val },
                                      'Rota padrão atualizada.'
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[95px]">
                                <EditableCell
                                  value={String(m.kmPadrao || 0)}
                                  mono
                                  tone={cellTone}
                                  displayValue={m.kmPadrao ? `${m.kmPadrao} km` : '—'}
                                  onSave={async (val) => {
                                    const parsed = Number(val.replace(',', '.'));
                                    if (Number.isFinite(parsed) && parsed >= 0) {
                                      await saveMotPatch(
                                        { kmPadrao: parsed },
                                        'KM do motorista atualizado.'
                                      );
                                    }
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[115px]">
                                <EditableCell
                                  value={String(m.valorDiariaPadrao || 0)}
                                  mono
                                  tone={cellTone}
                                  displayValue={
                                    m.valorDiariaPadrao ? formatBrl(m.valorDiariaPadrao) : '—'
                                  }
                                  onSave={async (val) => {
                                    const parsed = Number(val.replace(',', '.'));
                                    if (Number.isFinite(parsed) && parsed >= 0) {
                                      await saveMotPatch(
                                        { valorDiariaPadrao: parsed },
                                        'Diária padrão atualizada.'
                                      );
                                    }
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[160px]">
                                <select
                                  value={safeOwnerId}
                                  onChange={async (e) => {
                                    await saveMotPatch(
                                      { proprietarioId: e.target.value },
                                      'Vínculo com proprietário atualizado.'
                                    );
                                  }}
                                  className={
                                    isApproved
                                      ? 'w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/70 focus:border-emerald-500 focus:bg-white dark:focus:bg-[#0B0F17] focus:outline-none'
                                      : isDeclined
                                        ? 'w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-xs font-medium text-red-800 dark:text-red-300 hover:border-red-300 dark:hover:border-red-700 hover:bg-red-50 dark:hover:bg-red-950/70 focus:border-red-500 focus:bg-white dark:focus:bg-[#0B0F17] focus:outline-none'
                                        : inlineSelectCls
                                  }
                                >
                                  <option value="">Sem vínculo</option>
                                  {proprietarios.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.nomeCompleto}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2.5 py-2 min-w-[175px]">
                                <div className="flex flex-col gap-1">
                                  <SituacaoIndicator situacao={m.situacaoCadastral} />
                                  <select
                                    value={m.situacaoCadastral}
                                    aria-label={`Situação cadastral de ${m.nomeCompleto}`}
                                    onChange={async (e) => {
                                      const nextSit = e.target.value as SituacaoCadastral;
                                      if (nextSit === 'declinio') {
                                        setDeclinioPrompt({
                                          motorista: m,
                                          motivo: m.motivoDeclinio || '',
                                        });
                                        return;
                                      }
                                      await saveMotPatch(
                                        { situacaoCadastral: nextSit, motivoDeclinio: '' },
                                        `Status de ${m.nomeCompleto} atualizado para ${SITUACAO_LABELS[nextSit]}.`
                                      );
                                    }}
                                    className={
                                      isApproved
                                        ? 'rounded-md border border-emerald-400/70 dark:border-emerald-700/70 bg-emerald-100/80 dark:bg-emerald-950/70 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 focus:border-emerald-500 focus:outline-none'
                                        : isDeclined
                                          ? 'rounded-md border border-red-400/70 dark:border-red-700/70 bg-red-100/80 dark:bg-red-950/70 px-2 py-0.5 text-[11px] font-medium text-red-800 dark:text-red-300 focus:border-red-500 focus:outline-none'
                                          : statusSelectCls
                                    }
                                  >
                                    {(Object.keys(SITUACAO_LABELS) as SituacaoCadastral[]).map(
                                      (st) => (
                                        <option key={st} value={st}>
                                          {SITUACAO_LABELS[st]}
                                        </option>
                                      )
                                    )}
                                  </select>
                                  {isDeclined && m.motivoDeclinio && (
                                    <span
                                      className="max-w-[165px] truncate text-[10px] font-medium text-red-700 dark:text-red-300"
                                      title={m.motivoDeclinio}
                                    >
                                      Motivo: {m.motivoDeclinio}
                                    </span>
                                  )}
                                  {m.statusAtualizadoEm && (
                                    <span
                                      className={`font-mono text-[10px] ${
                                        isApproved
                                          ? 'text-emerald-700/75 dark:text-emerald-400/75'
                                          : isDeclined
                                            ? 'text-red-700/75 dark:text-red-400/75'
                                            : 'text-slate-400 dark:text-slate-500'
                                      }`}
                                    >
                                      Alt.: {formatIsoDateTimePtBr(m.statusAtualizadoEm)}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3.5 py-2 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {(() => {
                                    const waUrl = buildDriverWhatsappUrl(
                                      m.telefone,
                                      `Olá ${m.nomeCompleto}, aqui é da El Nathan Transportes.`
                                    );
                                    if (!waUrl) return null;
                                    return (
                                      <a
                                        href={waUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center justify-center rounded-md border border-emerald-500/35 bg-emerald-500/10 p-1.5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                                        title={`Chamar ${m.nomeCompleto} no WhatsApp`}
                                        aria-label={`WhatsApp de ${m.nomeCompleto}`}
                                      >
                                        <MessageCircle className="h-3.5 w-3.5" />
                                      </a>
                                    );
                                  })()}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedDriverId(m.id)}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap ${
                                      isApproved
                                        ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-100/70 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200/70 dark:hover:bg-emerald-900/60'
                                        : isDeclined
                                          ? 'border-red-300 dark:border-red-700/70 bg-red-100/70 dark:bg-red-950/70 text-red-800 dark:text-red-300 hover:bg-red-200/70 dark:hover:bg-red-900/60'
                                          : 'border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                                    }`}
                                    title="Abrir Ficha Completa (Raio-X) do Motorista"
                                  >
                                    <Eye className="h-3 w-3" />
                                    Ficha
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAccessModalMotorista(m)}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap ${
                                      motoristaAcessos.some((a) => a.motoristaId === m.id && a.ativo)
                                        ? 'border-emerald-400/70 dark:border-emerald-700/70 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                        : 'border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                                    }`}
                                    title="Configurar login e senha do Portal do Motorista"
                                  >
                                    <KeyRound className="h-3 w-3" />
                                    Portal
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingEntity({ type: 'motorista', data: m })}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                                      isApproved
                                        ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-100/70 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200/70 dark:hover:bg-emerald-900/60'
                                        : isDeclined
                                          ? 'border-red-300 dark:border-red-700/70 bg-red-100/70 dark:bg-red-950/70 text-red-800 dark:text-red-300 hover:bg-red-200/70 dark:hover:bg-red-900/60'
                                          : 'border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                                    }`}
                                    title="Editar motorista e status"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteMotorista(m)}
                                    className="inline-flex items-center gap-1 rounded-md border border-transparent p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                    title="Excluir motorista"
                                    aria-label={`Excluir motorista ${m.nomeCompleto}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
              </ScrollableTableCard>
            </div>
          )}

          {/* VEICULOS TABLE */}
          {activeSection === 'veiculos' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-white/[0.03] p-1">
                  {SITUACAO_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSituacaoFilter(opt.value)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        situacaoFilter === opt.value
                          ? opt.value === 'aprovado'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : opt.value === 'declinio'
                              ? 'bg-red-600 text-white shadow-xs'
                              : 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={tipoVeiculoFilter}
                    onChange={(e) =>
                      setTipoVeiculoFilter(e.target.value as 'todos' | TipoVeiculo)
                    }
                    className={selectFilterCls}
                  >
                    {TIPO_VEICULO_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={proprietarioFilter}
                    onChange={(e) => setProprietarioFilter(e.target.value)}
                    className={selectFilterCls}
                  >
                    <option value="todos">Todos os Proprietários</option>
                    {proprietarios.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nomeCompleto}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setManualModalMode('veiculo')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Novo Veículo
                  </button>
                </div>
              </div>

              <ScrollableTableCard header="Planilha editável da frota: clique em qualquer célula para atualizar placa, modelo, marca, ano, RENAVAM, tipo (Van, HR, VUC, Médio) ou proprietário.">
                <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        <th className="sticky left-0 z-10 min-w-[105px] border-r border-slate-200/80 dark:border-white/[0.07] bg-slate-50 dark:bg-[#111827] px-3.5 py-3">
                          Placa
                        </th>
                        <th className="px-3.5 py-3">Marca</th>
                        <th className="px-3.5 py-3">Modelo</th>
                        <th className="px-3.5 py-3">Ano</th>
                        <th className="px-3.5 py-3">RENAVAM</th>
                        <th className="px-3.5 py-3">Tipo</th>
                        <th className="px-3.5 py-3">Proprietário</th>
                        <th className="px-3.5 py-3">Motorista</th>
                        <th className="px-3.5 py-3">Validade CRLV</th>
                        <th className="px-3.5 py-3">Situação</th>
                        <th className="px-3.5 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                      {filteredVeiculos.length === 0 ? (
                        <tr>
                          <td
                            colSpan={11}
                            className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            Nenhum veículo encontrado para os filtros aplicados.
                          </td>
                        </tr>
                      ) : (
                        filteredVeiculos.map((v) => {
                          const crlvStatus = evaluateDateStatus(v.validadeCrlv);
                          const isVeiApproved = v.situacaoCadastral === 'aprovado';
                          const isVeiDeclined = v.situacaoCadastral === 'declinio';
                          const veiTone = isVeiApproved ? 'emerald' : isVeiDeclined ? 'red' : 'default';
                          const safePropId =
                            v.proprietarioId && propMap.has(v.proprietarioId)
                              ? v.proprietarioId
                              : '';
                          const safeMotId =
                            v.motoristaId && motMap.has(v.motoristaId) ? v.motoristaId : '';
                          const saveVeiPatch = (
                            patch: Parameters<typeof updateVeiculo>[2],
                            msg?: string
                          ) =>
                            safeAction(
                              () =>
                                updateVeiculo(v.id, v, {
                                  ...(patch.proprietarioId === undefined &&
                                  v.proprietarioId !== safePropId
                                    ? { proprietarioId: '' }
                                    : {}),
                                  ...(patch.motoristaId === undefined &&
                                  v.motoristaId !== safeMotId
                                    ? { motoristaId: '' }
                                    : {}),
                                  ...patch,
                                }),
                              msg
                            );
                          return (
                            <tr
                              key={v.id}
                              className={`transition-colors ${
                                isVeiApproved
                                  ? 'bg-emerald-50/85 dark:bg-emerald-950/35 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55'
                                  : isVeiDeclined
                                    ? 'bg-red-50/85 dark:bg-red-950/35 hover:bg-red-100/70 dark:hover:bg-red-950/55'
                                    : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.025]'
                              }`}
                            >
                              <td
                                className={`sticky left-0 z-10 min-w-[105px] border-r border-slate-200/80 dark:border-white/[0.07] px-2.5 py-2 ${
                                  isVeiApproved
                                    ? 'bg-emerald-50 dark:bg-[#0D211B]'
                                    : isVeiDeclined
                                      ? 'bg-red-50 dark:bg-[#240D12]'
                                      : 'bg-white dark:bg-[#0F1520]'
                                }`}
                              >
                                <EditableCell
                                  value={v.placa}
                                  mono
                                  tone={veiTone}
                                  onSave={async (val) => {
                                    await saveVeiPatch({ placa: val }, 'Placa atualizada.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[110px]">
                                <EditableCell
                                  value={v.marca}
                                  onSave={async (val) => {
                                    await saveVeiPatch({ marca: val }, 'Marca atualizada.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[140px]">
                                <EditableCell
                                  value={v.modelo}
                                  onSave={async (val) => {
                                    await saveVeiPatch({ modelo: val }, 'Modelo atualizado.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 w-[90px]">
                                <EditableCell
                                  value={v.ano}
                                  mono
                                  onSave={async (val) => {
                                    await saveVeiPatch({ ano: val }, 'Ano atualizado.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[125px]">
                                <EditableCell
                                  value={v.renavam}
                                  mono
                                  onSave={async (val) => {
                                    await saveVeiPatch({ renavam: val }, 'RENAVAM atualizado.');
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[105px]">
                                <select
                                  value={v.tipoVeiculo}
                                  onChange={async (e) => {
                                    await saveVeiPatch(
                                      { tipoVeiculo: e.target.value as TipoVeiculo },
                                      'Tipo de veículo atualizado.'
                                    );
                                  }}
                                  className={inlineSelectCls}
                                >
                                  <option value="">Sem categoria</option>
                                  <option value="Van">Van</option>
                                  <option value="HR">HR</option>
                                  <option value="VUC">VUC</option>
                                  <option value="Médio">Médio</option>
                                </select>
                              </td>
                              <td className="px-2.5 py-2 min-w-[155px]">
                                <select
                                  value={safePropId}
                                  onChange={async (e) => {
                                    await saveVeiPatch(
                                      { proprietarioId: e.target.value },
                                      'Proprietário do veículo atualizado.'
                                    );
                                  }}
                                  className={inlineSelectCls}
                                >
                                  <option value="">Sem vínculo</option>
                                  {proprietarios.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.nomeCompleto}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2.5 py-2 min-w-[145px]">
                                <select
                                  value={safeMotId}
                                  onChange={async (e) => {
                                    await saveVeiPatch(
                                      { motoristaId: e.target.value },
                                      'Motorista do veículo atualizado.'
                                    );
                                  }}
                                  className={inlineSelectCls}
                                >
                                  <option value="">Não vinculado</option>
                                  {motoristas.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.nomeCompleto}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2.5 py-2 min-w-[125px]">
                                <EditableCell
                                  value={v.validadeCrlv}
                                  type="date"
                                  mono
                                  displayValue={formatDatePtBr(v.validadeCrlv)}
                                  onSave={async (val) => {
                                    const nextSit = suggestSituacaoVeiculo({
                                      ...v,
                                      validadeCrlv: val,
                                    });
                                    await saveVeiPatch(
                                      {
                                        validadeCrlv: val,
                                        situacaoCadastral: nextSit,
                                      },
                                      'Validade do CRLV atualizada.'
                                    );
                                  }}
                                />
                                {crlvStatus === 'vencido' && (
                                  <span className="block px-2 text-[10px] font-medium text-red-700 dark:text-red-400">
                                    CRLV vencido
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 min-w-[155px]">
                                <div className="flex flex-col gap-1">
                                  <SituacaoIndicator situacao={v.situacaoCadastral} />
                                  <select
                                    value={v.situacaoCadastral}
                                    onChange={async (e) => {
                                      const nextSit = e.target.value as SituacaoCadastral;
                                      await saveVeiPatch(
                                        { situacaoCadastral: nextSit },
                                        `Status do veículo ${v.placa} atualizado.`
                                      );
                                    }}
                                    className={
                                      isVeiApproved
                                        ? 'rounded-md border border-emerald-400/70 dark:border-emerald-700/70 bg-emerald-100/80 dark:bg-emerald-950/70 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 focus:border-emerald-500 focus:outline-none'
                                        : isVeiDeclined
                                          ? 'rounded-md border border-red-400/70 dark:border-red-700/70 bg-red-100/80 dark:bg-red-950/70 px-2 py-0.5 text-[11px] font-medium text-red-800 dark:text-red-300 focus:border-red-500 focus:outline-none'
                                          : statusSelectCls
                                    }
                                  >
                                    {(Object.keys(SITUACAO_LABELS) as SituacaoCadastral[]).map(
                                      (st) => (
                                        <option key={st} value={st}>
                                          {SITUACAO_LABELS[st]}
                                        </option>
                                      )
                                    )}
                                  </select>
                                </div>
                              </td>
                              <td className="px-3.5 py-2 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingEntity({ type: 'veiculo', data: v })}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                                    title="Editar veículo"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteVeiculo(v)}
                                    className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                    title="Excluir veículo"
                                    aria-label={`Excluir veículo ${v.placa}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
              </ScrollableTableCard>
            </div>
          )}

          {/* PROPRIETARIOS TABLE */}
          {activeSection === 'proprietarios' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-white/[0.03] p-1">
                  {SITUACAO_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSituacaoFilter(opt.value)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        situacaoFilter === opt.value
                          ? opt.value === 'aprovado'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : opt.value === 'declinio'
                              ? 'bg-red-600 text-white shadow-xs'
                              : 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setManualModalMode('proprietario')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Novo Proprietário
                </button>
              </div>

              <ScrollableTableCard header="Selecione um motorista cadastrado diretamente na linha do proprietário ou clique em Vínculos para administrar motoristas e veículos.">
                <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        <th className="sticky left-0 z-10 min-w-[195px] border-r border-slate-200/80 dark:border-white/[0.07] bg-slate-50 dark:bg-[#111827] px-3.5 py-3">
                          Nome Completo / Razão Social
                        </th>
                        <th className="px-3.5 py-3">CPF / CNPJ</th>
                        <th className="px-3.5 py-3">Contato</th>
                        <th className="px-3.5 py-3">Motoristas (Cadastrados)</th>
                        <th className="px-3.5 py-3">Veículos</th>
                        <th className="px-3.5 py-3">Situação</th>
                        <th className="px-3.5 py-3 text-right">Vínculos / Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                      {filteredProprietarios.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            Nenhum proprietário cadastrado ainda.
                          </td>
                        </tr>
                      ) : (
                        filteredProprietarios.map((p) => {
                          const isPropApproved = p.situacaoCadastral === 'aprovado';
                          const isPropDeclined = p.situacaoCadastral === 'declinio';
                          const propTone = isPropApproved
                            ? 'emerald'
                            : isPropDeclined
                              ? 'red'
                              : 'default';
                          const linkedVei = veiculos.filter((v) => v.proprietarioId === p.id);
                          const linkedMot = motoristas.filter((m) => m.proprietarioId === p.id);
                          const selectableMotoristas = motoristas.filter(
                            (m) => m.proprietarioId !== p.id
                          );
                          return (
                            <tr
                              key={p.id}
                              className={`transition-colors ${
                                isPropApproved
                                  ? 'bg-emerald-50/85 dark:bg-emerald-950/35 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55'
                                  : isPropDeclined
                                    ? 'bg-red-50/85 dark:bg-red-950/35 hover:bg-red-100/70 dark:hover:bg-red-950/55'
                                    : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.025]'
                              }`}
                            >
                              <td
                                className={`sticky left-0 z-10 min-w-[195px] border-r border-slate-200/80 dark:border-white/[0.07] px-2.5 py-2 ${
                                  isPropApproved
                                    ? 'bg-emerald-50 dark:bg-[#0D211B]'
                                    : isPropDeclined
                                      ? 'bg-red-50 dark:bg-[#240D12]'
                                      : 'bg-white dark:bg-[#0F1520]'
                                }`}
                              >
                                <EditableCell
                                  value={p.nomeCompleto}
                                  tone={propTone}
                                  onSave={async (val) => {
                                    await safeAction(
                                      () => updateProprietario(p.id, { nomeCompleto: val }),
                                      'Nome do proprietário atualizado.'
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[140px]">
                                <EditableCell
                                  value={p.cpfCnpj}
                                  mono
                                  onSave={async (val) => {
                                    await safeAction(
                                      () => updateProprietario(p.id, { cpfCnpj: val }),
                                      'CPF/CNPJ atualizado.'
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[150px]">
                                <EditableCell
                                  value={p.contato}
                                  onSave={async (val) => {
                                    await safeAction(
                                      () => updateProprietario(p.id, { contato: val }),
                                      'Contato atualizado.'
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-2.5 py-2 min-w-[230px]">
                                <div className="space-y-1.5">
                                  {linkedMot.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {linkedMot.map((m) => (
                                        <span
                                          key={m.id}
                                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                                        >
                                          <span className="max-w-[140px] truncate">
                                            {m.nomeCompleto}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              await safeAction(
                                                () =>
                                                  updateMotorista(m.id, m, { proprietarioId: '' }),
                                                `Motorista "${m.nomeCompleto}" desvinculado.`
                                              );
                                            }}
                                            className="rounded p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                                            title="Desvincular motorista"
                                            aria-label={`Desvincular motorista ${m.nomeCompleto}`}
                                          >
                                            <X className="h-3 w-3" />
                                          </button>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <select
                                    value=""
                                    onChange={async (e) => {
                                      const motId = e.target.value;
                                      if (!motId) return;
                                      const target = motoristas.find((m) => m.id === motId);
                                      if (!target) return;
                                      await safeAction(
                                        () =>
                                          updateMotorista(target.id, target, {
                                            proprietarioId: p.id,
                                          }),
                                        `Motorista "${target.nomeCompleto}" vinculado a ${p.nomeCompleto}.`
                                      );
                                    }}
                                    className={`w-full rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2 py-1 text-[11px] focus:border-blue-500 focus:outline-none ${
                                      linkedMot.length === 0
                                        ? 'font-medium text-slate-800 dark:text-white'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <option value="">
                                      {motoristas.length === 0
                                        ? 'Nenhum motorista cadastrado'
                                        : linkedMot.length === 0
                                          ? 'Selecionar motorista cadastrado...'
                                          : '+ Vincular outro motorista...'}
                                    </option>
                                    {selectableMotoristas.map((m) => {
                                      const currentOwner = m.proprietarioId
                                        ? propMap.get(m.proprietarioId)?.nomeCompleto
                                        : '';
                                      return (
                                        <option key={m.id} value={m.id}>
                                          {m.nomeCompleto}
                                          {m.cpf ? ` (${m.cpf})` : ''}
                                          {currentOwner ? ` · Atual: ${currentOwner}` : ''}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>
                              </td>
                              <td className="px-3.5 py-2 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                                <span className="font-mono font-medium">{linkedVei.length}</span>{' '}
                                {linkedVei.length === 1 ? 'veículo' : 'veículos'}
                                {linkedVei.length > 0 && (
                                  <span className="mt-0.5 block font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                    {linkedVei.map((v) => v.placa).join(', ')}
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 min-w-[155px]">
                                <div className="flex flex-col gap-1">
                                  <SituacaoIndicator situacao={p.situacaoCadastral} />
                                  <select
                                    value={p.situacaoCadastral}
                                    onChange={async (e) => {
                                      const nextSit = e.target.value as SituacaoCadastral;
                                      await safeAction(
                                        () =>
                                          updateProprietario(p.id, {
                                            situacaoCadastral: nextSit,
                                          }),
                                        `Status de ${p.nomeCompleto} atualizado.`
                                      );
                                    }}
                                    className={
                                      isPropApproved
                                        ? 'rounded-md border border-emerald-400/70 dark:border-emerald-700/70 bg-emerald-100/80 dark:bg-emerald-950/70 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 focus:border-emerald-500 focus:outline-none'
                                        : isPropDeclined
                                          ? 'rounded-md border border-red-400/70 dark:border-red-700/70 bg-red-100/80 dark:bg-red-950/70 px-2 py-0.5 text-[11px] font-medium text-red-800 dark:text-red-300 focus:border-red-500 focus:outline-none'
                                          : statusSelectCls
                                    }
                                  >
                                    {(Object.keys(SITUACAO_LABELS) as SituacaoCadastral[]).map(
                                      (st) => (
                                        <option key={st} value={st}>
                                          {SITUACAO_LABELS[st]}
                                        </option>
                                      )
                                    )}
                                  </select>
                                </div>
                              </td>
                              <td className="px-3.5 py-2 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingEntity({ type: 'proprietario', data: p })
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                                    title="Editar proprietário"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedOwnerId(p.id)}
                                    className="rounded-md border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                                  >
                                    Vínculos
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteProprietario(p)}
                                    className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                    title="Excluir proprietário"
                                    aria-label={`Excluir proprietário ${p.nomeCompleto}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
              </ScrollableTableCard>
            </div>
          )}

          {/* DOCUMENTACAO & VENCIMENTOS */}
          {activeSection === 'documentos' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-white/[0.03] p-1">
                  <button
                    type="button"
                    onClick={() => setPendenciaTab('documentos')}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      pendenciaTab === 'documentos'
                        ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Arquivos Enviados ({filteredDocumentos.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendenciaTab('vencimentos')}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      pendenciaTab === 'vencimentos'
                        ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Controle de Vencimentos ({filteredPendencias.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setUploadModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Enviar Novo Documento
                </button>
              </div>

              {pendenciaTab === 'vencimentos' ? (
                <ScrollableTableCard
                  header="Documentos com validade vencida ou próxima do vencimento."
                  headerRight={
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: 'todos', label: 'Todos' },
                          { id: 'vencidos', label: 'Vencidos' },
                          { id: '7d', label: 'Até 7d' },
                          { id: '15d', label: 'Até 15d' },
                          { id: '30d', label: 'Até 30d' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVencimentoWindowFilter(opt.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            vencimentoWindowFilter === opt.id
                              ? opt.id === 'vencidos'
                                ? 'bg-red-600 text-white'
                                : 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  }
                >
                  <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          <th className="px-4 py-3">Situação da Validade</th>
                          <th className="px-4 py-3">Prazo</th>
                          <th className="px-4 py-3">Cadastro</th>
                          <th className="px-4 py-3">Identificação</th>
                          <th className="px-4 py-3">Detalhe do Vencimento</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                        {filteredPendencias.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                            >
                              Nenhum documento encontrado para este filtro de vencimento.
                            </td>
                          </tr>
                        ) : (
                          filteredPendencias.map((pen) => (
                            <tr
                              key={pen.id}
                              className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                            >
                              <td className="px-4 py-3 font-medium whitespace-nowrap">
                                {pen.categoria === 'vencido' ? (
                                  <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                                    Vencido
                                  </span>
                                ) : (
                                  <span className="text-slate-800 dark:text-white">
                                    A Vencer
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                                {pen.diasRestantes !== undefined ? (
                                  <span
                                    className={
                                      pen.diasRestantes < 0
                                        ? 'font-semibold text-red-700 dark:text-red-400'
                                        : 'text-slate-700 dark:text-slate-200'
                                    }
                                  >
                                    {pen.diasRestantes < 0
                                      ? `${Math.abs(pen.diasRestantes)}d em atraso`
                                      : pen.diasRestantes === 0
                                        ? 'Vence hoje'
                                        : `Em ${pen.diasRestantes}d`}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {pen.entidadeTipo}
                              </td>
                              <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                                {pen.entidadeTitulo}
                              </td>
                              <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                                {pen.descricao}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                </ScrollableTableCard>
              ) : (
                <ScrollableTableCard header="Arquivos enviados e datas de validade extraídas ou editáveis.">
                  <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          <th className="px-3.5 py-3">Tipo</th>
                          <th className="px-3.5 py-3">Arquivo Enviado</th>
                          <th className="px-3.5 py-3">Vínculo</th>
                          <th className="px-3.5 py-3">Validade</th>
                          <th className="px-3.5 py-3">Status</th>
                          <th className="px-3.5 py-3">Resumo da Extração</th>
                          <th className="px-3.5 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                        {filteredDocumentos.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                            >
                              Nenhum documento enviado ainda.
                            </td>
                          </tr>
                        ) : (
                          filteredDocumentos.map((d) => (
                            <tr
                              key={d.id}
                              className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                            >
                              <td className="px-3.5 py-2.5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                                {d.tipoDocumento}
                              </td>
                              <td className="px-3.5 py-2.5 max-w-[200px] truncate text-slate-700 dark:text-slate-300">
                                {d.nomeArquivo}
                              </td>
                              <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300">
                                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                                  {d.entidadeTipo}
                                </span>{' '}
                                · {d.entidadeNome}
                              </td>
                              <td className="px-2.5 py-2 min-w-[125px]">
                                <EditableCell
                                  value={d.dataValidade}
                                  type="date"
                                  mono
                                  requiredPending={false}
                                  displayValue={
                                    d.dataValidade ? formatDatePtBr(d.dataValidade) : 'Sem validade'
                                  }
                                  onSave={async (val) => {
                                    const nextStatus: StatusDocumento = val
                                      ? evaluateDateStatus(val)
                                      : d.statusDocumento;
                                    await safeAction(
                                      () =>
                                        updateDocumento(d.id, {
                                          dataValidade: val,
                                          statusDocumento: nextStatus,
                                        }),
                                      'Validade do documento atualizada.'
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-3.5 py-2.5">
                                <DocStatusIndicator status={d.statusDocumento} />
                              </td>
                              <td className="px-3.5 py-2.5 max-w-[260px] truncate text-slate-600 dark:text-slate-400">
                                {d.resumoExtracao || '—'}
                              </td>
                              <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {d.arquivoUrl ? (
                                    <a
                                      href={d.arquivoUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                      title="Abrir arquivo original"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                      Ver Arquivo
                                    </a>
                                  ) : (
                                    <span
                                      className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-2 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-300"
                                      title="Somente os dados extraídos foram salvos; o arquivo não foi salvo na nuvem."
                                    >
                                      Sem anexo na nuvem
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        type: 'documento',
                                        id: d.id,
                                        title: `o documento "${d.nomeArquivo}"`,
                                      })
                                    }
                                    className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                    title="Excluir documento"
                                    aria-label={`Excluir documento ${d.nomeArquivo}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                </ScrollableTableCard>
              )}
            </div>
          )}

          {/* FINANCEIRO */}
          {activeSection === 'financeiro' && (
            <FinanceiroSection
              uid={user.uid}
              lancamentos={lancamentos}
              categoriasFinanceiras={categoriasFinanceiras}
              proprietarios={proprietarios}
              motoristas={motoristas}
              veiculos={veiculos}
              searchQuery={searchQuery}
              onNewLancamento={() => setManualModalMode('financeiro')}
              onToast={showToast}
            />
          )}

          {/* ROTAS & DIARIAS (AO LADO DE FINANCEIRO) */}
          {activeSection === 'fretes' && (
            <FretesSection
              uid={user.uid}
              diasTrabalhados={diasTrabalhados}
              fretes={fretes}
              proprietarios={proprietarios}
              motoristas={motoristas}
              veiculos={veiculos}
              categoriasFinanceiras={categoriasFinanceiras}
              tarifasTabela={tarifasTabela}
              searchQuery={searchQuery}
              onNewFrete={() => setManualModalMode('frete')}
              onToast={showToast}
            />
          )}

          {/* PORTAL DO MOTORISTA (ACESSOS & REPASSES SANITIZADOS) */}
          {activeSection === 'portal_motoristas' && (
            <PortalMotoristasSection
              ownerUid={user.uid}
              motoristas={motoristas}
              motoristaAcessos={motoristaAcessos}
              motoristaExtratos={motoristaExtratos}
              motoristaSolicitacoes={motoristaSolicitacoes}
              motoristaRecuperacoes={motoristaRecuperacoes}
              diasTrabalhados={diasTrabalhados}
              fretes={fretes}
              veiculos={veiculos}
              searchQuery={searchQuery}
              sessionToken={localStorage.getItem('elnathan_session_token') || ''}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      {uploadModalOpen && (
        <DocumentUploadModal
          user={user}
          proprietarios={proprietarios}
          motoristas={motoristas}
          veiculos={veiculos}
          onClose={() => setUploadModalOpen(false)}
          onSaved={(msg) => showToast('success', msg)}
        />
      )}

      {manualModalMode && (
        <ManualEntryModal
          mode={manualModalMode}
          uid={user.uid}
          proprietarios={proprietarios}
          motoristas={motoristas}
          veiculos={veiculos}
          categoriasFinanceiras={categoriasFinanceiras}
          tarifasTabela={tarifasTabela}
          onClose={() => setManualModalMode(null)}
          onCreated={(msg) => showToast('success', msg)}
        />
      )}

      {selectedOwner && (
        <OwnerDetailDrawer
          proprietario={selectedOwner}
          proprietarios={proprietarios}
          motoristas={motoristas}
          veiculos={veiculos}
          documentos={documentos}
          onClose={() => setSelectedOwnerId(null)}
        />
      )}

      {selectedDriver && (
        <DriverDetailDrawer
          motorista={selectedDriver}
          proprietarios={proprietarios}
          veiculos={veiculos}
          documentos={documentos}
          diasTrabalhados={diasTrabalhados}
          fretes={fretes}
          access={motoristaAcessos.find((a) => a.motoristaId === selectedDriver.id) || null}
          onClose={() => setSelectedDriverId(null)}
          onEdit={() => {
            setEditingEntity({ type: 'motorista', data: selectedDriver });
            setSelectedDriverId(null);
          }}
          onOpenAccessModal={() => setAccessModalMotorista(selectedDriver)}
          onOpenUploadModal={() => setUploadModalOpen(true)}
          onToast={showToast}
        />
      )}

      {importDriversOpen && (
        <DriverImportModal
          uid={user.uid}
          existingMotoristas={motoristas}
          onClose={() => setImportDriversOpen(false)}
          onImported={(msg) => showToast('success', msg)}
        />
      )}

      {declinioPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Motivo do Declínio
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {declinioPrompt.motorista.nomeCompleto}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeclinioPrompt(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <div className="flex flex-wrap gap-1.5">
                {DECLINIO_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setDeclinioPrompt((prev) => (prev ? { ...prev, motivo: preset } : prev))
                    }
                    className={`rounded-md border px-2.5 py-1 text-[11px] transition-colors ${
                      declinioPrompt.motivo === preset
                        ? 'border-red-600 bg-red-600 text-white'
                        : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 hover:border-red-400'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={declinioPrompt.motivo}
                onChange={(e) =>
                  setDeclinioPrompt((prev) =>
                    prev ? { ...prev, motivo: e.target.value } : prev
                  )
                }
                placeholder="Descreva o motivo do declínio (ex.: reprovado na GR, falta de documento)..."
                className="w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-red-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 dark:border-white/[0.07] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setDeclinioPrompt(null)}
                className="rounded-lg border border-slate-300 dark:border-white/[0.1] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingDeclinio}
                onClick={async () => {
                  const target = declinioPrompt;
                  setSavingDeclinio(true);
                  try {
                    await updateMotorista(target.motorista.id, target.motorista, {
                      situacaoCadastral: 'declinio',
                      motivoDeclinio: target.motivo,
                    });
                    showToast(
                      'success',
                      `Status de ${target.motorista.nomeCompleto} atualizado para Declínio.`
                    );
                    setDeclinioPrompt(null);
                  } catch (err) {
                    showToast(
                      'error',
                      err instanceof Error ? err.message : 'Erro ao registrar declínio.'
                    );
                  } finally {
                    setSavingDeclinio(false);
                  }
                }}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {savingDeclinio ? 'Salvando...' : 'Confirmar Declínio'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingEntity && (
        <EditEntityModal
          entity={editingEntity}
          proprietarios={proprietarios}
          motoristas={motoristas}
          veiculos={veiculos}
          onClose={() => setEditingEntity(null)}
          onSaved={(msg) => showToast('success', msg)}
          onRequestDelete={(target) => {
            if (target.type === 'motorista') requestDeleteMotorista(target.data);
            else if (target.type === 'veiculo') requestDeleteVeiculo(target.data);
            else requestDeleteProprietario(target.data);
          }}
        />
      )}

      {accessModalMotorista && (
        <DriverAccessModal
          ownerUid={user.uid}
          motorista={accessModalMotorista}
          existingAccess={
            motoristaAcessos.find((a) => a.motoristaId === accessModalMotorista.id) || null
          }
          diasTrabalhados={diasTrabalhados}
          fretes={fretes}
          veiculos={veiculos}
          onClose={() => setAccessModalMotorista(null)}
          onSaved={(msg) => showToast('success', msg)}
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Confirmar Exclusão"
          targetName={deleteTarget.title}
          warning={deleteTarget.warning}
          busy={deletingBusy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDeleteAction}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] max-w-sm">
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs shadow-xl backdrop-blur-md ${
              toast.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-50/95 dark:bg-emerald-950/95 text-emerald-800 dark:text-emerald-200'
                : 'border-red-500/40 bg-red-50/95 dark:bg-red-950/95 text-red-800 dark:text-red-200'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded p-0.5 text-current opacity-70 hover:opacity-100"
              aria-label="Fechar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
