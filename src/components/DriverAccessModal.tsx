import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  DiaTrabalhado,
  Frete,
  Motorista,
  MotoristaAcesso,
  Veiculo,
} from '../types/fleet';
import {
  buildWhatsappCredentialsUrl,
  formatBrazilianPhone,
  generateEasyDriverPin,
  normalizeBrazilianPhoneDigits,
  normalizeDriverLogin,
  provisionDriverAccount,
  suggestDriverLogin,
  syncMotoristaExtratosForDriver,
} from '../lib/driverPortalService';
import { firebaseProjectId } from '../lib/firebase';

interface DriverAccessModalProps {
  ownerUid: string;
  motorista: Motorista;
  existingAccess?: MotoristaAcesso | null;
  diasTrabalhados: DiaTrabalhado[];
  fretes: Frete[];
  veiculos: Veiculo[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

const labelCls = 'mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300';

export function DriverAccessModal({
  ownerUid,
  motorista,
  existingAccess = null,
  diasTrabalhados,
  fretes,
  veiculos,
  onClose,
  onSaved,
}: DriverAccessModalProps) {
  const [loginInput, setLoginInput] = useState(
    () => existingAccess?.telefoneContato || existingAccess?.portalLogin || suggestDriverLogin(motorista)
  );
  const [recoveryEmail, setRecoveryEmail] = useState(() => existingAccess?.recoveryEmail || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [ativo, setAtivo] = useState(existingAccess ? existingAccess.ativo : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [providerDisabled, setProviderDisabled] = useState(false);
  const [copied, setCopied] = useState(false);

  const normalizedPreview = useMemo(() => normalizeDriverLogin(loginInput), [loginInput]);
  const isEditingSameLogin =
    Boolean(existingAccess) &&
    (existingAccess?.portalLogin === normalizedPreview.portalLogin ||
      existingAccess?.authEmail === normalizedPreview.authEmail);

  const targetPhoneDigits = useMemo(() => {
    if (normalizedPreview.isPhone && normalizedPreview.phoneDigits.length >= 10) {
      return normalizedPreview.phoneDigits;
    }
    return normalizeBrazilianPhoneDigits(motorista.telefone);
  }, [normalizedPreview, motorista.telefone]);

  const whatsappShareUrl = useMemo(() => {
    if (targetPhoneDigits.length < 10) return '';
    return buildWhatsappCredentialsUrl({
      telefoneRaw: targetPhoneDigits,
      motoristaNome: motorista.nomeCompleto,
      loginLabel: normalizedPreview.isPhone
        ? formatBrazilianPhone(targetPhoneDigits)
        : normalizedPreview.portalLogin || loginInput.trim(),
      senha: passwordInput.trim() || '(sua senha cadastrada)',
    });
  }, [targetPhoneDigits, motorista.nomeCompleto, normalizedPreview, loginInput, passwordInput]);

  function handleGeneratePin() {
    setPasswordInput(generateEasyDriverPin());
    setShowPassword(true);
  }

  async function handleCopyCredentials() {
    const cleanLogin = normalizedPreview.isPhone
      ? formatBrazilianPhone(normalizedPreview.phoneDigits)
      : normalizedPreview.portalLogin || loginInput.trim();
    const text = [
      `Portal do Motorista — El Nathan Transportes`,
      `Motorista: ${motorista.nomeCompleto}`,
      `Login: ${cleanLogin}`,
      passwordInput.trim() ? `Senha: ${passwordInput.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setProviderDisabled(false);

    if (!normalizedPreview.portalLogin) {
      setError('Informe um telefone com DDD, CPF ou usuário válido para o motorista.');
      return;
    }

    if ((!existingAccess || !isEditingSameLogin) && passwordInput.trim().length < 6) {
      setError('Defina uma senha com pelo menos 6 caracteres para o motorista.');
      return;
    }

    const cleanRecovery = recoveryEmail.trim().toLowerCase();
    if (cleanRecovery && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanRecovery)) {
      setError('O e-mail para recuperação não parece válido.');
      return;
    }

    setSaving(true);
    try {
      const savedAccess = await provisionDriverAccount({
        ownerUid,
        motorista,
        loginInput,
        newPassword: passwordInput.trim() || undefined,
        ativo,
        recoveryEmail: cleanRecovery,
        existingAccess,
      });

      const syncedCount = await syncMotoristaExtratosForDriver({
        ownerUid,
        motoristaId: motorista.id,
        driverUid: savedAccess.driverUid,
        diasTrabalhados,
        fretes,
        veiculos,
      });

      const loginLabel = normalizedPreview.isPhone
        ? formatBrazilianPhone(savedAccess.portalLogin)
        : savedAccess.portalLogin;

      onSaved(
        `Acesso de ${motorista.nomeCompleto} salvo (login: ${loginLabel}) e ${syncedCount} lançamento(s) sincronizado(s).`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao configurar acesso do motorista.';
      if (msg === 'PROVIDER_DISABLED') {
        setProviderDisabled(true);
        setError(
          'O provedor E-mail/senha precisa estar ativo no Firebase Console para criar contas individuais de motoristas.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Acesso ao Portal do Motorista
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {motorista.nomeCompleto}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
            aria-label="Fechar janela"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-6">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p>
              Com este acesso, o motorista entra com o <strong>telefone e senha</strong> e visualiza{' '}
              <strong>apenas o próprio repasse</strong> e suas finanças pessoais.
            </p>
          </div>

          {error && (
            <div className="space-y-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              <p>{error}</p>
              {providerDisabled && (
                <p>
                  Ative em{' '}
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    Firebase Authentication &gt; Sign-in method &gt; E-mail/senha
                  </a>{' '}
                  e tente salvar novamente.
                </p>
              )}
            </div>
          )}

          <div>
            <label className={labelCls}>
              Telefone com DDD (recomendado), CPF ou usuário *
            </label>
            <input
              type="text"
              value={loginInput}
              onChange={(e) => setLoginInput(e.target.value)}
              placeholder="Ex.: (11) 99999-8888 ou 12345678900"
              className={`${inputCls} font-mono`}
              required
            />
            {normalizedPreview.portalLogin && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                O motorista vai digitar no Portal:{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">
                  {normalizedPreview.isPhone
                    ? formatBrazilianPhone(normalizedPreview.phoneDigits)
                    : normalizedPreview.portalLogin}
                </strong>
              </p>
            )}
          </div>

          <div>
            <label className={labelCls}>
              E-mail para recuperação automática (opcional)
            </label>
            <input
              type="email"
              value={recoveryEmail}
              onChange={(e) => setRecoveryEmail(e.target.value)}
              placeholder="motorista@email.com (se informado, recebe link direto)"
              className={inputCls}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEditingSameLogin
                  ? 'Nova Senha (deixe em branco para manter a atual)'
                  : 'Senha de Acesso (mín. 6 caracteres) *'}
              </label>
              <button
                type="button"
                onClick={handleGeneratePin}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                Gerar senha de 6 dígitos
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={isEditingSameLogin ? '•••••• (opcional)' : 'Mínimo 6 caracteres'}
                className={`${inputCls} pr-10 font-mono`}
                required={!isEditingSameLogin}
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isEditingSameLogin && passwordInput.trim().length > 0 && (
            <p className="rounded-lg border border-blue-500/25 bg-blue-500/10 px-3.5 py-2.5 text-[11px] text-blue-800 dark:text-blue-200">
              A nova senha substituirá a senha anterior automaticamente ao salvar. Use o botão{' '}
              <strong>WhatsApp</strong> abaixo se quiser enviar ao motorista.
            </p>
          )}

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Acesso ativo (desmarque para bloquear o motorista imediatamente)</span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-white/[0.07] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCredentials}
                disabled={!normalizedPreview.portalLogin}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar
                  </>
                )}
              </button>

              {whatsappShareUrl && (
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar Acesso'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
