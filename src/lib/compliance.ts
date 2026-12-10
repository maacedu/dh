import type {
  DiaTrabalhado,
  Documento,
  Frete,
  LancamentoFinanceiro,
  Motorista,
  PendenciaItem,
  Proprietario,
  SituacaoCadastral,
  StatusDiaTrabalhado,
  StatusDocumento,
  StatusFinanceiro,
  StatusFrete,
  TipoLancamento,
  TurnoTrabalho,
  Veiculo,
} from '../types/fleet';

export const SITUACAO_LABELS: Record<SituacaoCadastral, string> = {
  aprovado: 'Aprovado',
  declinio: 'Declínio',
  em_analise: 'Em Análise',
  pendente: 'Em Revisão',
  documentacao_vencida: 'Documentação Vencida',
};

export const STATUS_DOC_LABELS: Record<StatusDocumento, string> = {
  valido: 'Válido',
  vencido: 'Vencido',
  a_vencer: 'A Vencer (30d)',
  pendente: 'Em Revisão',
  em_analise: 'Em Análise',
};

export const TIPO_LANCAMENTO_LABELS: Record<TipoLancamento, string> = {
  receita: 'Receita',
  despesa: 'Despesa',
  repasse: 'Repasse',
};

export const STATUS_FINANCEIRO_LABELS: Record<StatusFinanceiro, string> = {
  pago: 'Pago',
  pendente: 'Em Aberto',
  atrasado: 'Atrasado',
  cancelado: 'Cancelado',
};

export const STATUS_FRETE_LABELS: Record<StatusFrete, string> = {
  agendado: 'Agendado',
  em_transito: 'Em Trânsito',
  entregue: 'Entregue',
  faturado: 'Faturado',
  cancelado: 'Cancelado',
};

export const TURNO_TRABALHO_LABELS: Record<TurnoTrabalho, string> = {
  dia_completo: 'Dia Completo',
  meia_diaria: 'Meia Diária',
  extra: 'Diária Extra',
};

export const STATUS_DIA_LABELS: Record<StatusDiaTrabalhado, string> = {
  trabalhado: 'Trabalhado',
  folga: 'Folga',
  falta: 'Falta',
  feriado: 'Feriado',
};

export const DEFAULT_CATEGORIAS_FINANCEIRAS: Array<{
  nome: string;
  tipoPadrao: TipoLancamento;
  descricao: string;
}> = [
  { nome: 'Frete / Faturamento', tipoPadrao: 'receita', descricao: 'Receitas de transporte e viagens' },
  { nome: 'Repasse Proprietário', tipoPadrao: 'repasse', descricao: 'Repasse de valores a agregados e proprietários' },
  { nome: 'Pagamento Motorista', tipoPadrao: 'repasse', descricao: 'Comissões, diárias e pagamentos de motoristas' },
  { nome: 'Combustível', tipoPadrao: 'despesa', descricao: 'Abastecimento e vale-combustível da frota' },
  { nome: 'Manutenção', tipoPadrao: 'despesa', descricao: 'Oficina, peças, pneus e revisões preventivas' },
  { nome: 'Documentação / Taxas', tipoPadrao: 'despesa', descricao: 'CRLV, IPVA, ANTT, seguros e licenciamento' },
];

export function formatBrl(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDiffDays(dateStr: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const today = new Date(`${getTodayIso()}T00:00:00`);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function evaluateDateStatus(dateStr: string): 'valido' | 'a_vencer' | 'vencido' | 'pendente' {
  const diffDays = computeDiffDays(dateStr);
  if (diffDays === null) return 'pendente';
  if (diffDays < 0) return 'vencido';
  if (diffDays <= 30) return 'a_vencer';
  return 'valido';
}

export function formatDatePtBr(dateStr: string): string {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatIsoDateTimePtBr(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function computeMotoristaPendingFields(m: Partial<Motorista>): string[] {
  const missing: string[] = [];
  if (!m.nomeCompleto?.trim()) missing.push('Nome completo');
  if (!m.cpf?.trim()) missing.push('CPF');
  if (!m.cnh?.trim()) missing.push('CNH');
  if (!m.telefone?.trim()) missing.push('Telefone');
  return missing;
}

export function computeVeiculoPendingFields(v: Partial<Veiculo>): string[] {
  const missing: string[] = [];
  if (!v.placa?.trim()) missing.push('Placa');
  if (!v.modelo?.trim()) missing.push('Modelo');
  if (!v.marca?.trim()) missing.push('Marca');
  if (!v.ano?.trim()) missing.push('Ano');
  if (!v.renavam?.trim()) missing.push('RENAVAM');
  if (!v.tipoVeiculo?.trim()) missing.push('Tipo de veículo');
  if (!v.proprietarioId?.trim()) missing.push('Proprietário');
  if (!v.validadeCrlv?.trim()) missing.push('Validade CRLV');
  return missing;
}

export function computeProprietarioPendingFields(p: Partial<Proprietario>): string[] {
  const missing: string[] = [];
  if (!p.nomeCompleto?.trim()) missing.push('Nome completo');
  if (!p.cpfCnpj?.trim()) missing.push('CPF/CNPJ');
  if (!p.contato?.trim()) missing.push('Contato');
  return missing;
}

export function suggestSituacaoMotorista(m: Partial<Motorista>): SituacaoCadastral {
  const validadeStatus = evaluateDateStatus(m.validadeCnh || '');
  if (validadeStatus === 'vencido') return 'documentacao_vencida';
  return m.situacaoCadastral || 'em_analise';
}

export function suggestSituacaoVeiculo(v: Partial<Veiculo>): SituacaoCadastral {
  const validadeStatus = evaluateDateStatus(v.validadeCrlv || '');
  if (validadeStatus === 'vencido') return 'documentacao_vencida';
  return v.situacaoCadastral || 'em_analise';
}

export function normalizeDigitsOnly(raw: string | undefined | null): string {
  return (raw || '').replace(/\D/g, '');
}

export function normalizePlateOnly(raw: string | undefined | null): string {
  return (raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function isValidBrazilianCpf(raw: string | undefined | null): boolean {
  const digits = normalizeDigitsOnly(raw);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  return remainder === Number(digits[10]);
}

export function formatCpfMask(raw: string | undefined | null): string {
  const digits = normalizeDigitsOnly(raw).slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function formatPhoneMask(raw: string | undefined | null): string {
  let digits = normalizeDigitsOnly(raw);
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatCepMask(raw: string | undefined | null): string {
  const digits = normalizeDigitsOnly(raw).slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function formatPlateMask(raw: string | undefined | null): string {
  return normalizePlateOnly(raw).slice(0, 7);
}

export function buildDriverWhatsappUrl(telefoneRaw: string | undefined | null, message?: string): string {
  let digits = normalizeDigitsOnly(telefoneRaw);
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.length < 10) return '';
  const base = `https://wa.me/55${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export const DECLINIO_PRESETS: string[] = [
  'Reprovado na Gerenciadora de Risco',
  'Documentação irregular ou pendente',
  'Falta sem justificativa',
  'Desistência do motorista',
  'Veículo fora do perfil operacional',
];

export interface DuplicateMatch {
  field: string;
  existingId: string;
  existingLabel: string;
}

export function findMotoristaDuplicates(
  candidate: { cpf?: string; cnh?: string; telefone?: string; placa?: string },
  existing: Motorista[],
  excludeId?: string
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const cpf = normalizeDigitsOnly(candidate.cpf);
  const cnh = normalizeDigitsOnly(candidate.cnh);
  const tel = normalizeDigitsOnly(candidate.telefone);
  const placa = normalizePlateOnly(candidate.placa);

  for (const m of existing) {
    if (excludeId && m.id === excludeId) continue;
    if (cpf.length >= 11 && normalizeDigitsOnly(m.cpf) === cpf) {
      matches.push({ field: 'CPF', existingId: m.id, existingLabel: m.nomeCompleto });
    }
    if (cnh.length >= 9 && normalizeDigitsOnly(m.cnh) === cnh) {
      matches.push({ field: 'CNH', existingId: m.id, existingLabel: m.nomeCompleto });
    }
    if (tel.length >= 10 && normalizeDigitsOnly(m.telefone) === tel) {
      matches.push({ field: 'Telefone', existingId: m.id, existingLabel: m.nomeCompleto });
    }
    if (placa.length >= 7 && normalizePlateOnly(m.placa) === placa) {
      matches.push({ field: 'Placa', existingId: m.id, existingLabel: m.nomeCompleto });
    }
  }
  return matches;
}

export function findVeiculoDuplicates(
  candidate: { placa?: string; renavam?: string },
  existing: Veiculo[],
  excludeId?: string
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const placa = normalizePlateOnly(candidate.placa);
  const renavam = normalizeDigitsOnly(candidate.renavam);

  for (const v of existing) {
    if (excludeId && v.id === excludeId) continue;
    if (placa.length >= 7 && normalizePlateOnly(v.placa) === placa) {
      matches.push({
        field: 'Placa',
        existingId: v.id,
        existingLabel: `${v.placa}${v.modelo ? ` (${v.modelo})` : ''}`,
      });
    }
    if (renavam.length >= 9 && normalizeDigitsOnly(v.renavam) === renavam) {
      matches.push({
        field: 'RENAVAM',
        existingId: v.id,
        existingLabel: `${v.placa}${v.modelo ? ` (${v.modelo})` : ''}`,
      });
    }
  }
  return matches;
}

export function findProprietarioDuplicates(
  candidate: { cpfCnpj?: string },
  existing: Proprietario[],
  excludeId?: string
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const docDigits = normalizeDigitsOnly(candidate.cpfCnpj);
  if (docDigits.length < 11) return matches;

  for (const p of existing) {
    if (excludeId && p.id === excludeId) continue;
    if (normalizeDigitsOnly(p.cpfCnpj) === docDigits) {
      matches.push({ field: 'CPF/CNPJ', existingId: p.id, existingLabel: p.nomeCompleto });
    }
  }
  return matches;
}

export function generatePendencias(
  motoristas: Motorista[],
  veiculos: Veiculo[],
  _proprietarios: Proprietario[],
  documentos: Documento[]
): PendenciaItem[] {
  const items: PendenciaItem[] = [];

  for (const m of motoristas) {
    const cnhValidity = evaluateDateStatus(m.validadeCnh);
    const dias = computeDiffDays(m.validadeCnh) ?? undefined;
    if (cnhValidity === 'vencido') {
      items.push({
        id: `mot-cnh-vencida-${m.id}`,
        entidadeTipo: 'motorista',
        entidadeId: m.id,
        entidadeTitulo: m.nomeCompleto,
        categoria: 'vencido',
        descricao: `CNH vencida em ${formatDatePtBr(m.validadeCnh)}.`,
        dataReferencia: m.validadeCnh,
        diasRestantes: dias,
      });
    } else if (cnhValidity === 'a_vencer') {
      items.push({
        id: `mot-cnh-avencer-${m.id}`,
        entidadeTipo: 'motorista',
        entidadeId: m.id,
        entidadeTitulo: m.nomeCompleto,
        categoria: 'a_vencer',
        descricao: `CNH vence em ${formatDatePtBr(m.validadeCnh)}.`,
        dataReferencia: m.validadeCnh,
        diasRestantes: dias,
      });
    }
  }

  for (const v of veiculos) {
    const crlvValidity = evaluateDateStatus(v.validadeCrlv);
    const dias = computeDiffDays(v.validadeCrlv) ?? undefined;
    if (crlvValidity === 'vencido') {
      items.push({
        id: `vei-crlv-vencido-${v.id}`,
        entidadeTipo: 'veiculo',
        entidadeId: v.id,
        entidadeTitulo: `${v.placa}${v.modelo ? ` · ${v.modelo}` : ''}`,
        categoria: 'vencido',
        descricao: `CRLV vencido em ${formatDatePtBr(v.validadeCrlv)}.`,
        dataReferencia: v.validadeCrlv,
        diasRestantes: dias,
      });
    } else if (crlvValidity === 'a_vencer') {
      items.push({
        id: `vei-crlv-avencer-${v.id}`,
        entidadeTipo: 'veiculo',
        entidadeId: v.id,
        entidadeTitulo: `${v.placa}${v.modelo ? ` · ${v.modelo}` : ''}`,
        categoria: 'a_vencer',
        descricao: `CRLV vence em ${formatDatePtBr(v.validadeCrlv)}.`,
        dataReferencia: v.validadeCrlv,
        diasRestantes: dias,
      });
    }
  }

  for (const docItem of documentos) {
    const docStatus = docItem.dataValidade
      ? evaluateDateStatus(docItem.dataValidade)
      : docItem.statusDocumento;
    const dias = computeDiffDays(docItem.dataValidade) ?? undefined;
    const isDuplicateCnhOrCrlv =
      (docItem.entidadeTipo === 'motorista' && docItem.tipoDocumento === 'CNH') ||
      (docItem.entidadeTipo === 'veiculo' && docItem.tipoDocumento === 'CRLV');
    if (isDuplicateCnhOrCrlv) continue;

    if (docStatus === 'vencido') {
      items.push({
        id: `doc-vencido-${docItem.id}`,
        entidadeTipo: docItem.entidadeTipo,
        entidadeId: docItem.entidadeId,
        entidadeTitulo: `${docItem.tipoDocumento} · ${docItem.entidadeNome}`,
        categoria: 'vencido',
        descricao: `Documento "${docItem.nomeArquivo}" vencido em ${formatDatePtBr(docItem.dataValidade)}.`,
        dataReferencia: docItem.dataValidade,
        diasRestantes: dias,
      });
    } else if (docStatus === 'a_vencer') {
      items.push({
        id: `doc-avencer-${docItem.id}`,
        entidadeTipo: docItem.entidadeTipo,
        entidadeId: docItem.entidadeId,
        entidadeTitulo: `${docItem.tipoDocumento} · ${docItem.entidadeNome}`,
        categoria: 'a_vencer',
        descricao: `Documento "${docItem.nomeArquivo}" vence em ${formatDatePtBr(docItem.dataValidade)}.`,
        dataReferencia: docItem.dataValidade,
        diasRestantes: dias,
      });
    }
  }

  const orderWeight: Record<PendenciaItem['categoria'], number> = {
    vencido: 0,
    a_vencer: 1,
    faltante: 2,
    campo_pendente: 3,
  };

  return items.sort((a, b) => {
    const wDiff = orderWeight[a.categoria] - orderWeight[b.categoria];
    if (wDiff !== 0) return wDiff;
    return (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999);
  });
}

export async function exportFleetToExcel(
  motoristas: Motorista[],
  veiculos: Veiculo[],
  proprietarios: Proprietario[],
  documentos: Documento[],
  pendencias: PendenciaItem[],
  lancamentos: LancamentoFinanceiro[] = [],
  fretes: Frete[] = [],
  diasTrabalhados: DiaTrabalhado[] = []
): Promise<void> {
  const XLSX = await import('xlsx');
  const propMap = new Map(proprietarios.map((p) => [p.id, p]));
  const motMap = new Map(motoristas.map((m) => [m.id, m]));
  const veiMap = new Map(veiculos.map((v) => [v.id, v]));

  const motoristasRows = motoristas.map((m) => {
    const linkedVei = veiculos.find((v) => v.motoristaId === m.id);
    const linkedVeiPlaca = linkedVei?.placa || '';
    return {
      'Nome Completo': m.nomeCompleto || '—',
      'Tipo de Veículo': m.tipoVeiculo || linkedVei?.tipoVeiculo || '—',
      CPF: m.cpf || '—',
      CNH: m.cnh || '—',
      Telefone: m.telefone || '—',
      Placa: m.placa || linkedVeiPlaca || '—',
      'Rota Padrão': m.rotaPadrao || '—',
      'KM Padrão': m.kmPadrao || 0,
      'Diária Padrão (R$)': m.valorDiariaPadrao || 0,
      'Chave PIX': m.chavePix || '',
      Banco: m.bancoNome || '',
      'Titular PIX': m.pixTitular || '',
      CEP: m.cep || '',
      Endereço: m.endereco || '',
      'Cidade/UF': m.cidadeUf || '',
      'Contato Emergência': m.contatoEmergenciaNome || '',
      'Tel. Emergência': m.contatoEmergenciaTelefone || '',
      'Proprietário Vinculado': m.proprietarioId
        ? propMap.get(m.proprietarioId)?.nomeCompleto || m.proprietarioId
        : 'Sem vínculo',
      'Situação Cadastral': SITUACAO_LABELS[m.situacaoCadastral] || m.situacaoCadastral,
      'Motivo do Declínio': m.motivoDeclinio || '',
      Observações: m.observacoes || '',
    };
  });

  const veiculosRows = veiculos.map((v) => ({
    Placa: v.placa || '—',
    Marca: v.marca || '—',
    Modelo: v.modelo || '—',
    Ano: v.ano || '—',
    RENAVAM: v.renavam || '—',
    'Tipo de Veículo': v.tipoVeiculo || '—',
    'Proprietário': v.proprietarioId
      ? propMap.get(v.proprietarioId)?.nomeCompleto || v.proprietarioId
      : 'Sem vínculo',
    'Motorista Vinculado': v.motoristaId
      ? motMap.get(v.motoristaId)?.nomeCompleto || v.motoristaId
      : 'Não vinculado',
    'Validade CRLV': formatDatePtBr(v.validadeCrlv),
    'Situação Cadastral': SITUACAO_LABELS[v.situacaoCadastral] || v.situacaoCadastral,
    Observações: v.observacoes || '',
  }));

  const proprietariosRows = proprietarios.map((p) => {
    const linkedVeis = veiculos.filter((v) => v.proprietarioId === p.id);
    const linkedMots = motoristas.filter((m) => m.proprietarioId === p.id);
    return {
      'Nome Completo / Razão Social': p.nomeCompleto || '—',
      'CPF / CNPJ': p.cpfCnpj || '—',
      Contato: p.contato || '—',
      'Veículos Vinculados (Qtd)': linkedVeis.length,
      'Placas Vinculadas': linkedVeis.map((v) => v.placa).join(', ') || 'Nenhum',
      'Motoristas Vinculados (Qtd)': linkedMots.length,
      'Nomes dos Motoristas': linkedMots.map((m) => m.nomeCompleto).join(', ') || 'Nenhum',
      'Situação Cadastral': SITUACAO_LABELS[p.situacaoCadastral] || p.situacaoCadastral,
      Observações: p.observacoes || '',
    };
  });

  const documentosRows = documentos.map((d) => ({
    'Tipo de Documento': d.tipoDocumento,
    Arquivo: d.nomeArquivo,
    'Vínculo (Tipo)': d.entidadeTipo.toUpperCase(),
    'Vínculo (Nome/Placa)': d.entidadeNome,
    Validade: formatDatePtBr(d.dataValidade),
    Status: STATUS_DOC_LABELS[d.statusDocumento] || d.statusDocumento,
    Resumo: d.resumoExtracao || '',
  }));

  const vencimentosRows = pendencias.map((pen) => ({
    Alerta: pen.categoria === 'vencido' ? 'Vencido' : 'A Vencer (30d)',
    'Tipo de Cadastro': pen.entidadeTipo.toUpperCase(),
    'Identificação': pen.entidadeTitulo,
    Descrição: pen.descricao,
    'Data Referência': pen.dataReferencia ? formatDatePtBr(pen.dataReferencia) : '—',
  }));

  const financeiroRows = lancamentos.map((l) => ({
    Descrição: l.descricao,
    Tipo: TIPO_LANCAMENTO_LABELS[l.tipo] || l.tipo,
    Categoria: l.categoria,
    Valor: l.valor,
    Vencimento: l.dataVencimento ? formatDatePtBr(l.dataVencimento) : '—',
    Pagamento: l.dataPagamento ? formatDatePtBr(l.dataPagamento) : '—',
    Status: STATUS_FINANCEIRO_LABELS[l.status] || l.status,
    Proprietário: l.proprietarioId ? propMap.get(l.proprietarioId)?.nomeCompleto || '—' : '—',
    Motorista: l.motoristaId ? motMap.get(l.motoristaId)?.nomeCompleto || '—' : '—',
    Veículo: l.veiculoId ? veiMap.get(l.veiculoId)?.placa || '—' : '—',
    Observações: l.observacoes || '',
  }));

  const fretesRows = fretes.map((f) => {
    const lucro = Math.round(((f.valorFrete || 0) - (f.valorRepasse || 0)) * 100) / 100;
    return {
      Cliente: f.cliente,
      Origem: f.origem || '—',
      Destino: f.destino || '—',
      'Data Saída': f.dataSaida ? formatDatePtBr(f.dataSaida) : '—',
      Veículo: f.tipoVeiculo || (f.veiculoId ? veiMap.get(f.veiculoId)?.tipoVeiculo || '—' : '—'),
      'KM Rodado': f.kmRodado || 0,
      'Valor Frete': f.valorFrete,
      'Valor Repasse': f.valorRepasse,
      'Lucro (R$)': lucro,
      Status: STATUS_FRETE_LABELS[f.status] || f.status,
      Proprietário: f.proprietarioId ? propMap.get(f.proprietarioId)?.nomeCompleto || '—' : '—',
      Motorista: f.motoristaId ? motMap.get(f.motoristaId)?.nomeCompleto || '—' : '—',
      Placa: f.veiculoId ? veiMap.get(f.veiculoId)?.placa || '—' : '—',
      Observações: f.observacoes || '',
    };
  });

  const diasRows = diasTrabalhados.map((d) => {
    const valorCliente = d.valorCliente ?? 0;
    const valorRepasse = d.valorDiaria ?? 0;
    const lucro =
      d.lucroEmpresa !== undefined
        ? d.lucroEmpresa
        : valorCliente > 0
          ? Math.round((valorCliente - valorRepasse) * 100) / 100
          : 0;
    return {
      Data: formatDatePtBr(d.data),
      Motorista: motMap.get(d.motoristaId)?.nomeCompleto || '—',
      Placa: d.placa || veiMap.get(d.veiculoId)?.placa || '—',
      Veículo: d.tipoVeiculo || veiMap.get(d.veiculoId)?.tipoVeiculo || '—',
      KM: d.kmRodado || 0,
      Proprietário: d.proprietarioId ? propMap.get(d.proprietarioId)?.nomeCompleto || '—' : '—',
      'Rota / Operação': d.rota || '—',
      Modalidade: TURNO_TRABALHO_LABELS[d.turno] || d.turno,
      'Valor Cliente (R$)': valorCliente,
      'Repasse Motorista (R$)': valorRepasse,
      'Lucro El Nathan (R$)': lucro,
      Status: STATUS_DIA_LABELS[d.status] || d.status,
      Observações: d.observacoes || '',
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(motoristasRows), 'Motoristas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(veiculosRows), 'Veículos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(proprietariosRows), 'Proprietários');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(documentosRows), 'Documentação');
  if (vencimentosRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(vencimentosRows), 'Vencimentos');
  }
  if (diasRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(diasRows), 'Dias Trabalhados');
  }
  if (financeiroRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(financeiroRows), 'Financeiro');
  }
  if (fretesRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(fretesRows), 'Fretes');
  }

  XLSX.writeFile(wb, `El_Nathan_Transportes_Cadastros_${getTodayIso()}.xlsx`);
}

export async function downloadMotoristasImportTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const sampleRows = [
    {
      'Nome Completo': 'João da Silva Exemplo',
      'Tipo de Veículo': 'Van',
      CPF: '000.000.000-00',
      CNH: '12345678900',
      Telefone: '(11) 99999-8888',
      Placa: 'ABC1D23',
      'Rota Padrão': 'Guarulhos · Grande SP',
      'KM Padrão': 45,
      'Diária Padrão': 250,
      'Chave PIX': '000.000.000-00',
      Banco: 'Nubank',
      'Titular PIX': 'João da Silva Exemplo',
      CEP: '01310-100',
      Endereço: 'Av. Paulista, 1000',
      'Cidade/UF': 'São Paulo/SP',
      'Contato Emergência': 'Maria da Silva',
      'Tel. Emergência': '(11) 98888-7777',
      Situação: 'em_analise',
      Observações: 'Linha de exemplo — substitua pelos seus motoristas',
    },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleRows), 'Motoristas');
  XLSX.writeFile(wb, 'Modelo_Importacao_Motoristas_El_Nathan.xlsx');
}

export async function exportWorkdaysPdf(params: {
  monthLabel: string;
  yearMonth: string;
  periodLabel: string;
  dias: DiaTrabalhado[];
  motorista?: Motorista | null;
  motoristas: Motorista[];
  proprietarios: Proprietario[];
  veiculos: Veiculo[];
}): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const { monthLabel, yearMonth, periodLabel, dias, motorista, motoristas, proprietarios, veiculos } =
    params;
  const motMap = new Map(motoristas.map((m) => [m.id, m]));
  const propMap = new Map(proprietarios.map((p) => [p.id, p]));
  const veiMap = new Map(veiculos.map((v) => [v.id, v]));

  const sortedDias = [...dias].sort((a, b) => a.data.localeCompare(b.data));
  const trabalhadosCount = sortedDias.filter((d) => d.status === 'trabalhado').length;
  const extrasCount = sortedDias.filter(
    (d) => d.status === 'trabalhado' && d.turno === 'extra'
  ).length;
  const folgasFaltasCount = sortedDias.filter((d) => d.status !== 'trabalhado').length;
  const totalValor = sortedDias.reduce((acc, d) => acc + (d.valorDiaria || 0), 0);
  const totalCliente = sortedDias.reduce((acc, d) => acc + (d.valorCliente || 0), 0);
  const totalLucro = sortedDias.reduce((acc, d) => {
    if (d.lucroEmpresa !== undefined) return acc + d.lucroEmpresa;
    if ((d.valorCliente || 0) > 0) return acc + ((d.valorCliente || 0) - (d.valorDiaria || 0));
    return acc;
  }, 0);
  const hasFinancialClientData = totalCliente > 0 || sortedDias.some((d) => d.lucroEmpresa !== undefined);

  const docPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  docPdf.setFillColor(15, 23, 42);
  docPdf.rect(0, 0, 210, 28, 'F');
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(15);
  docPdf.text('EL NATHAN TRANSPORTES', 14, 12);
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9.5);
  docPdf.text(
    `Comprovante de Diárias e Rotas Trabalhadas · ${monthLabel} (${periodLabel})`,
    14,
    19.5
  );
  docPdf.setFontSize(8);
  docPdf.setTextColor(203, 213, 225);
  docPdf.text(`Emitido em ${formatDatePtBr(getTodayIso())}`, 196, 12, { align: 'right' });

  let cursorY = 36;
  docPdf.setTextColor(15, 23, 42);

  if (motorista) {
    const linkedPlate =
      motorista.placa || veiculos.find((v) => v.motoristaId === motorista.id)?.placa || '—';
    const propName = motorista.proprietarioId
      ? propMap.get(motorista.proprietarioId)?.nomeCompleto || '—'
      : 'Sem vínculo';

    docPdf.setFillColor(248, 250, 252);
    docPdf.setDrawColor(226, 232, 240);
    docPdf.roundedRect(14, cursorY - 4, 182, 22, 2, 2, 'FD');

    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(10.5);
    docPdf.text(`Motorista: ${motorista.nomeCompleto}`, 18, cursorY + 2);
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(8.5);
    docPdf.setTextColor(71, 85, 105);
    docPdf.text(
      `CPF: ${motorista.cpf || '—'}   ·   CNH: ${motorista.cnh || '—'}   ·   Placa: ${linkedPlate}`,
      18,
      cursorY + 8
    );
    docPdf.text(
      `Proprietário: ${propName}${motorista.rotaPadrao ? `   ·   Rota Padrão: ${motorista.rotaPadrao}` : ''}`,
      18,
      cursorY + 13.5
    );
    cursorY += 25;
  }

  const head = motorista
    ? [['Data', 'Rota / Operação', 'Placa', 'KM / Veíc.', 'Status', 'Cliente', 'Repasse', 'Lucro']]
    : [['Data', 'Motorista', 'Rota / Operação', 'KM / Veíc.', 'Status', 'Cliente', 'Repasse', 'Lucro']];

  const body = sortedDias.map((d) => {
    const motName = motMap.get(d.motoristaId)?.nomeCompleto || '—';
    const plate = d.placa || veiMap.get(d.veiculoId)?.placa || '—';
    const veicTipo = d.tipoVeiculo || veiMap.get(d.veiculoId)?.tipoVeiculo || '';
    const kmVeicLabel =
      d.kmRodado || veicTipo
        ? `${d.kmRodado ? `${d.kmRodado} km` : '—'}${veicTipo ? ` · ${veicTipo}` : ''}`
        : '—';
    const valCli = d.valorCliente || 0;
    const valRep = d.valorDiaria || 0;
    const valLucro =
      d.lucroEmpresa !== undefined
        ? d.lucroEmpresa
        : valCli > 0
          ? Math.round((valCli - valRep) * 100) / 100
          : 0;
    if (motorista) {
      return [
        formatDatePtBr(d.data),
        d.rota || '—',
        plate,
        kmVeicLabel,
        STATUS_DIA_LABELS[d.status] || d.status,
        valCli > 0 ? formatBrl(valCli) : '—',
        formatBrl(valRep),
        valCli > 0 || d.lucroEmpresa !== undefined ? formatBrl(valLucro) : '—',
      ];
    }
    return [
      formatDatePtBr(d.data),
      motName,
      d.rota || '—',
      kmVeicLabel,
      STATUS_DIA_LABELS[d.status] || d.status,
      valCli > 0 ? formatBrl(valCli) : '—',
      formatBrl(valRep),
      valCli > 0 || d.lucroEmpresa !== undefined ? formatBrl(valLucro) : '—',
    ];
  });

  autoTable(docPdf, {
    startY: cursorY,
    head,
    body:
      body.length > 0
        ? body
        : [['Sem registros no período', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY =
    ((docPdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
      cursorY + 20) + 8;

  let summaryY = finalY;
  const boxHeight = hasFinancialClientData ? 24 : 18;
  if (summaryY + boxHeight + 4 > 282) {
    docPdf.addPage();
    summaryY = 20;
  }
  docPdf.setFillColor(236, 253, 245);
  docPdf.setDrawColor(167, 243, 208);
  docPdf.roundedRect(14, summaryY, 182, boxHeight, 2, 2, 'FD');

  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(8.8);
  docPdf.setTextColor(6, 95, 70);
  docPdf.text(
    `Trabalhados: ${trabalhadosCount} dia(s)   ·   Extras: ${extrasCount}   ·   Folgas/Faltas/Feriados: ${folgasFaltasCount}`,
    18,
    summaryY + 7
  );
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(10.5);
  if (hasFinancialClientData) {
    docPdf.text(
      `Cliente: ${formatBrl(totalCliente)}   ·   Repasse: ${formatBrl(totalValor)}   ·   Lucro: ${formatBrl(totalLucro)}`,
      192,
      summaryY + 18,
      { align: 'right' }
    );
  } else {
    docPdf.text(`TOTAL REPASSE NO PERÍODO: ${formatBrl(totalValor)}`, 192, summaryY + 13.2, {
      align: 'right',
    });
  }

  const safeSlug = (motorista ? motorista.nomeCompleto : 'Folha_Completa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

  docPdf.save(`El_Nathan_Diarias_${safeSlug}_${yearMonth}.pdf`);
}

export async function exportDriverExtratoPdf(params: {
  motoristaNome: string;
  monthLabel: string;
  yearMonth: string;
  periodLabel: string;
  extratos: Array<{
    data: string;
    rota: string;
    placa: string;
    kmRodado: number;
    tipoVeiculo: string;
    status: string;
    valorRepasse: number;
  }>;
  despesasTotal: number;
  extrasTotal: number;
}): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const {
    motoristaNome,
    monthLabel,
    yearMonth,
    periodLabel,
    extratos,
    despesasTotal,
    extrasTotal,
  } = params;

  const sorted = [...extratos].sort((a, b) => a.data.localeCompare(b.data));
  const totalRepasse = sorted.reduce((acc, item) => acc + (item.valorRepasse || 0), 0);
  const saldoLiquido = Math.round((totalRepasse + extrasTotal - despesasTotal) * 100) / 100;

  const docPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  docPdf.setFillColor(15, 23, 42);
  docPdf.rect(0, 0, 210, 28, 'F');
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(15);
  docPdf.text('EL NATHAN TRANSPORTES', 14, 12);
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9.5);
  docPdf.text(`Extrato de Repasses · ${monthLabel} (${periodLabel})`, 14, 19.5);
  docPdf.setFontSize(8);
  docPdf.setTextColor(203, 213, 225);
  docPdf.text(`Emitido em ${formatDatePtBr(getTodayIso())}`, 196, 12, { align: 'right' });

  docPdf.setTextColor(15, 23, 42);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(11);
  docPdf.text(`Motorista: ${motoristaNome}`, 14, 38);

  autoTable(docPdf, {
    startY: 44,
    head: [['Data', 'Rota / Operação', 'Placa', 'KM / Veículo', 'Status', 'Repasse (R$)']],
    body:
      sorted.length > 0
        ? sorted.map((item) => [
            formatDatePtBr(item.data),
            item.rota || '—',
            item.placa || '—',
            item.kmRodado || item.tipoVeiculo
              ? `${item.kmRodado ? `${item.kmRodado} km` : '—'}${item.tipoVeiculo ? ` · ${item.tipoVeiculo}` : ''}`
              : '—',
            STATUS_DIA_LABELS[item.status as StatusDiaTrabalhado] ||
              STATUS_FRETE_LABELS[item.status as StatusFrete] ||
              item.status,
            formatBrl(item.valorRepasse || 0),
          ])
        : [['Sem lançamentos no período', '', '', '', '', '']],
    styles: { fontSize: 8.2, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 5: { halign: 'right', fontStyle: 'bold' } },
    margin: { left: 14, right: 14 },
  });

  const finalY =
    ((docPdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 64) + 8;

  docPdf.setFillColor(236, 253, 245);
  docPdf.setDrawColor(167, 243, 208);
  docPdf.roundedRect(14, finalY, 182, 24, 2, 2, 'FD');
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9);
  docPdf.setTextColor(6, 95, 70);
  docPdf.text(
    `Total de Repasses: ${formatBrl(totalRepasse)}   ·   Entradas Extras: ${formatBrl(extrasTotal)}   ·   Meus Gastos: ${formatBrl(despesasTotal)}`,
    18,
    finalY + 8
  );
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(11);
  docPdf.text(`SALDO LÍQUIDO NO PERÍODO: ${formatBrl(saldoLiquido)}`, 192, finalY + 18, {
    align: 'right',
  });

  const safeSlug = motoristaNome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

  docPdf.save(`Extrato_Motorista_${safeSlug}_${yearMonth}.pdf`);
}
