import { useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { Motorista, SituacaoCadastral, TipoVeiculo } from '../types/fleet';
import {
  downloadMotoristasImportTemplate,
  findMotoristaDuplicates,
  formatCepMask,
  formatCpfMask,
  formatPhoneMask,
  formatPlateMask,
  isValidBrazilianCpf,
  normalizeDigitsOnly,
  normalizePlateOnly,
  SITUACAO_LABELS,
} from '../lib/compliance';
import { importMotoristasBatch } from '../lib/fleetService';

interface DriverImportModalProps {
  uid: string;
  existingMotoristas: Motorista[];
  onClose: () => void;
  onImported: (message: string) => void;
}

type NewMotoristaInput = Omit<
  Motorista,
  'id' | 'ownerUid' | 'camposPendentes' | 'createdAt' | 'updatedAt'
>;

interface ParsedImportRow {
  rowIndex: number;
  payload: NewMotoristaInput;
  missingName: boolean;
  invalidCpf: boolean;
  duplicateReason: string;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseTipoVeiculoValue(raw: unknown): TipoVeiculo {
  const norm = normalizeHeaderKey(String(raw ?? ''));
  if (!norm) return '';
  if (norm.includes('van')) return 'Van';
  if (norm === 'hr' || norm.includes('hyundai hr')) return 'HR';
  if (norm.includes('vuc')) return 'VUC';
  if (norm.includes('medio') || norm.includes('3/4') || norm.includes('toco')) return 'Médio';
  return '';
}

function parseSituacaoValue(raw: unknown): SituacaoCadastral {
  const norm = normalizeHeaderKey(String(raw ?? ''));
  if (norm.includes('aprovad')) return 'aprovado';
  if (norm.includes('declin') || norm.includes('recus') || norm.includes('reprov')) return 'declinio';
  if (norm.includes('vencid')) return 'documentacao_vencida';
  if (norm.includes('pendente') || norm.includes('revis')) return 'pendente';
  return 'em_analise';
}

function parseNumberCell(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  const cleaned = String(raw ?? '')
    .replace(/[R$\s]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  for (const key of Object.keys(row)) {
    const norm = normalizeHeaderKey(key);
    if (aliases.includes(norm)) {
      const val = row[key];
      if (val !== undefined && val !== null) {
        return String(val).trim();
      }
    }
  }
  return '';
}

function pickRawField(row: Record<string, unknown>, aliases: string[]): unknown {
  for (const key of Object.keys(row)) {
    const norm = normalizeHeaderKey(key);
    if (aliases.includes(norm)) {
      return row[key];
    }
  }
  return '';
}

export function DriverImportModal({
  uid,
  existingMotoristas,
  onClose,
  onImported,
}: DriverImportModalProps) {
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [skipInvalidCpf, setSkipInvalidCpf] = useState(true);

  async function handleFile(file: File) {
    setError('');
    setParsing(true);
    setFileName(file.name);
    setRows([]);

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = wb.SheetNames[0];
      if (!firstSheetName) {
        throw new Error('A planilha selecionada não possui abas.');
      }
      const sheet = wb.Sheets[firstSheetName];
      const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (rawObjects.length === 0) {
        throw new Error('Nenhuma linha de dados encontrada na primeira aba da planilha.');
      }

      const seenCpfs = new Set<string>();
      const seenCnhs = new Set<string>();
      const seenPhones = new Set<string>();
      const seenPlates = new Set<string>();

      const parsedRows: ParsedImportRow[] = rawObjects.map((raw, idx) => {
        const nomeCompleto = pickField(raw, ['nome completo', 'nome', 'motorista', 'nome motorista']);
        const cpfRaw = pickField(raw, ['cpf', 'documento', 'cpf motorista']);
        const cpf = normalizeDigitsOnly(cpfRaw) ? formatCpfMask(cpfRaw) : '';
        const cnh = normalizeDigitsOnly(pickField(raw, ['cnh', 'n da cnh', 'numero cnh', 'registro cnh']));
        const telRaw = pickField(raw, ['telefone', 'celular', 'whatsapp', 'contato', 'fone']);
        const telefone = normalizeDigitsOnly(telRaw) ? formatPhoneMask(telRaw) : '';
        const placaRaw = pickField(raw, ['placa', 'placa veiculo', 'placa do veiculo']);
        const placa = formatPlateMask(placaRaw);
        const tipoVeiculo = parseTipoVeiculoValue(
          pickField(raw, ['tipo de veiculo', 'tipo veiculo', 'veiculo', 'categoria', 'tipo'])
        );
        const rotaPadrao = pickField(raw, ['rota padrao', 'rota', 'operacao']);
        const kmPadrao = parseNumberCell(pickRawField(raw, ['km padrao', 'km']));
        const valorDiariaPadrao = parseNumberCell(
          pickRawField(raw, ['diaria padrao', 'diaria', 'valor diaria', 'valor diaria padrao', 'diaria r'])
        );
        const chavePix = pickField(raw, ['chave pix', 'pix', 'dados pix']);
        const bancoNome = pickField(raw, ['banco', 'nome banco', 'instituicao']);
        const pixTitular = pickField(raw, ['titular pix', 'titular', 'favorecido']);
        const cepRaw = pickField(raw, ['cep']);
        const cep = normalizeDigitsOnly(cepRaw) ? formatCepMask(cepRaw) : '';
        const endereco = pickField(raw, ['endereco', 'logradouro', 'rua']);
        const cidadeUf = pickField(raw, ['cidade uf', 'cidade', 'municipio']);
        const contatoEmergenciaNome = pickField(raw, [
          'contato emergencia',
          'emergencia',
          'nome emergencia',
        ]);
        const emergTelRaw = pickField(raw, [
          'tel emergencia',
          'telefone emergencia',
          'celular emergencia',
        ]);
        const contatoEmergenciaTelefone = normalizeDigitsOnly(emergTelRaw)
          ? formatPhoneMask(emergTelRaw)
          : '';
        const situacaoCadastral = parseSituacaoValue(
          pickField(raw, ['situacao', 'situacao cadastral', 'status'])
        );
        const motivoDeclinio =
          situacaoCadastral === 'declinio'
            ? pickField(raw, ['motivo do declinio', 'motivo declinio', 'motivo'])
            : '';
        const observacoes = pickField(raw, ['observacoes', 'observacao', 'obs']);

        const missingName = nomeCompleto.length < 2;
        const cpfDigits = normalizeDigitsOnly(cpf);
        const invalidCpf = cpfDigits.length > 0 && !isValidBrazilianCpf(cpfDigits);

        const dupMatches = findMotoristaDuplicates(
          { cpf, cnh, telefone, placa },
          existingMotoristas
        );
        const reasons: string[] = dupMatches.map(
          (d) => `${d.field} já existe em ${d.existingLabel}`
        );

        const cnhDigits = normalizeDigitsOnly(cnh);
        const phoneDigits = normalizeDigitsOnly(telefone);
        const plateClean = normalizePlateOnly(placa);

        if (cpfDigits.length >= 11) {
          if (seenCpfs.has(cpfDigits)) reasons.push('CPF repetido na planilha');
          seenCpfs.add(cpfDigits);
        }
        if (cnhDigits.length >= 9) {
          if (seenCnhs.has(cnhDigits)) reasons.push('CNH repetida na planilha');
          seenCnhs.add(cnhDigits);
        }
        if (phoneDigits.length >= 10) {
          if (seenPhones.has(phoneDigits)) reasons.push('Telefone repetido na planilha');
          seenPhones.add(phoneDigits);
        }
        if (plateClean.length >= 7) {
          if (seenPlates.has(plateClean)) reasons.push('Placa repetida na planilha');
          seenPlates.add(plateClean);
        }

        return {
          rowIndex: idx + 2,
          payload: {
            nomeCompleto,
            cpf,
            cnh,
            categoriaCnh: '',
            validadeCnh: '',
            telefone,
            placa,
            tipoVeiculo,
            proprietarioId: '',
            situacaoCadastral,
            rotaPadrao,
            kmPadrao,
            valorDiariaPadrao,
            chavePix,
            bancoNome,
            pixTitular,
            cep,
            endereco,
            cidadeUf,
            contatoEmergenciaNome,
            contatoEmergenciaTelefone,
            motivoDeclinio,
            observacoes,
          },
          missingName,
          invalidCpf,
          duplicateReason: reasons[0] || '',
        };
      });

      setRows(parsedRows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao ler a planilha. Use um arquivo .xlsx ou .csv válido.'
      );
    } finally {
      setParsing(false);
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  const stats = useMemo(() => {
    const semNome = rows.filter((r) => r.missingName).length;
    const duplicados = rows.filter((r) => !r.missingName && Boolean(r.duplicateReason)).length;
    const cpfInvalido = rows.filter((r) => !r.missingName && r.invalidCpf).length;
    const readyRows = rows.filter((r) => {
      if (r.missingName) return false;
      if (skipDuplicates && r.duplicateReason) return false;
      if (skipInvalidCpf && r.invalidCpf) return false;
      return true;
    });
    return { semNome, duplicados, cpfInvalido, readyRows };
  }, [rows, skipDuplicates, skipInvalidCpf]);

  async function handleConfirmImport() {
    if (stats.readyRows.length === 0) return;
    setError('');
    setImporting(true);
    try {
      const count = await importMotoristasBatch(
        uid,
        stats.readyRows.map((r) => r.payload)
      );
      onImported(`${count} motorista(s) importado(s) com sucesso para o sistema.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gravar importação de motoristas.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Importar Motoristas por Planilha (.xlsx / .csv)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Cadastre dezenas de motoristas de uma vez com validação de CPF e verificação de duplicidade.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
            aria-label="Fechar importação"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Template & Upload Zone */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
                  dragActive
                    ? 'border-blue-500 bg-blue-500/10'
                    : 'border-slate-300 dark:border-white/[0.12] bg-slate-50/70 dark:bg-[#0B0F17] hover:border-blue-400/60 dark:hover:border-white/[0.22]'
                }`}
              >
                {parsing ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
                    <p className="text-sm font-medium text-slate-800 dark:text-white">
                      Lendo planilha {fileName}...
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-medium text-slate-800 dark:text-white">
                      {fileName
                        ? `Planilha carregada: ${fileName}`
                        : 'Arraste uma planilha Excel ou CSV aqui'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Formatos aceitos: .xlsx, .xls ou .csv
                    </p>
                    <label className="mt-3 cursor-pointer rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-4 py-1.5 text-xs font-medium text-slate-800 dark:text-white shadow-xs hover:bg-slate-50 dark:hover:bg-white/[0.06]">
                      Selecionar Planilha
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleFileInput}
                        className="hidden"
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] p-4">
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-white">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Planilha Modelo
                </p>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Colunas reconhecidas: Nome Completo, Tipo de Veículo, CPF, CNH, Telefone, Placa, Chave PIX, Banco, Endereço, Emergência e Situação.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void downloadMotoristasImportTemplate()}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <Download className="h-3.5 w-3.5" />
                Baixar Modelo (.xlsx)
              </button>
            </div>
          </div>

          {/* Preview Results */}
          {rows.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Linhas lidas</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">
                    {rows.length}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5">
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Prontos p/ importar</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {stats.readyRows.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Duplicados</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">
                    {stats.duplicados}
                  </p>
                </div>
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5">
                  <p className="text-[11px] text-red-700 dark:text-red-300">CPF inválido / Sem nome</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold text-red-700 dark:text-red-300 tabular-nums">
                    {stats.cpfInvalido + stats.semNome}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/[0.2] text-blue-600"
                  />
                  Pular linhas duplicadas (CPF/CNH/Telefone/Placa já existentes)
                </label>
                <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={skipInvalidCpf}
                    onChange={(e) => setSkipInvalidCpf(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/[0.2] text-blue-600"
                  />
                  Pular linhas com CPF inválido
                </label>
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-[#111827] border-b border-slate-200/80 dark:border-white/[0.07] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Linha</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Nome</th>
                      <th className="px-3 py-2.5">Veículo / Placa</th>
                      <th className="px-3 py-2.5">CPF</th>
                      <th className="px-3 py-2.5">Chave PIX</th>
                      <th className="px-3 py-2.5">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                    {rows.slice(0, 80).map((row) => {
                      const willSkip =
                        row.missingName ||
                        (skipDuplicates && Boolean(row.duplicateReason)) ||
                        (skipInvalidCpf && row.invalidCpf);
                      return (
                        <tr
                          key={row.rowIndex}
                          className={willSkip ? 'opacity-55 bg-red-50/40 dark:bg-red-950/15' : ''}
                        >
                          <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">
                            {row.rowIndex}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.missingName ? (
                              <span className="font-semibold text-red-600 dark:text-red-400">
                                Sem nome
                              </span>
                            ) : row.invalidCpf ? (
                              <span className="font-semibold text-red-600 dark:text-red-400">
                                CPF inválido
                              </span>
                            ) : row.duplicateReason ? (
                              <span
                                className="font-medium text-red-600 dark:text-red-400"
                                title={row.duplicateReason}
                              >
                                Duplicado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Pronto
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                            {row.payload.nomeCompleto || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {row.payload.tipoVeiculo || '—'}
                            {row.payload.placa ? ` · ${row.payload.placa}` : ''}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {row.payload.cpf || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300 max-w-[160px] truncate">
                            {row.payload.chavePix || '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {SITUACAO_LABELS[row.payload.situacaoCadastral]}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {rows.length > 80 && (
                  <p className="border-t border-slate-200 dark:border-white/[0.06] px-3 py-2 text-[11px] text-slate-500">
                    Exibindo as primeiras 80 linhas de {rows.length}. Todas as linhas válidas serão importadas.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {rows.length > 0
              ? `${stats.readyRows.length} motorista(s) selecionado(s) para gravação em lote.`
              : 'Envie uma planilha para pré-visualizar os motoristas.'}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={importing || stats.readyRows.length === 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-45"
            >
              {importing ? 'Importando...' : `Importar ${stats.readyRows.length} Motorista(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
