export type SituacaoCadastral =
  | 'aprovado'
  | 'declinio'
  | 'pendente'
  | 'documentacao_vencida'
  | 'em_analise';

export type TipoVeiculo = '' | 'Van' | 'HR' | 'VUC' | 'Médio';

export type TipoDocumento =
  | 'CNH'
  | 'CRLV'
  | 'Comprovante de Endereço'
  | 'ANTT / RNTRC'
  | 'Contrato / Procuração'
  | 'Outro';

export type EntidadeTipo = 'motorista' | 'veiculo' | 'proprietario';

export type StatusDocumento =
  | 'valido'
  | 'vencido'
  | 'a_vencer'
  | 'pendente'
  | 'em_analise';

export interface Proprietario {
  id: string;
  ownerUid: string;
  nomeCompleto: string;
  cpfCnpj: string;
  contato: string;
  situacaoCadastral: SituacaoCadastral;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Motorista {
  id: string;
  ownerUid: string;
  nomeCompleto: string;
  cpf: string;
  cnh: string;
  categoriaCnh: string;
  validadeCnh: string;
  telefone: string;
  placa?: string;
  tipoVeiculo?: TipoVeiculo;
  proprietarioId: string;
  situacaoCadastral: SituacaoCadastral;
  camposPendentes: string[];
  observacoes?: string;
  rotaPadrao?: string;
  kmPadrao?: number;
  valorDiariaPadrao?: number;
  chavePix?: string;
  bancoNome?: string;
  pixTitular?: string;
  cep?: string;
  endereco?: string;
  cidadeUf?: string;
  contatoEmergenciaNome?: string;
  contatoEmergenciaTelefone?: string;
  motivoDeclinio?: string;
  statusAtualizadoEm?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Veiculo {
  id: string;
  ownerUid: string;
  placa: string;
  modelo: string;
  marca: string;
  ano: string;
  renavam: string;
  tipoVeiculo: TipoVeiculo;
  proprietarioId: string;
  motoristaId: string;
  validadeCrlv: string;
  situacaoCadastral: SituacaoCadastral;
  camposPendentes: string[];
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Documento {
  id: string;
  ownerUid: string;
  tipoDocumento: TipoDocumento;
  nomeArquivo: string;
  mimeType: string;
  entidadeTipo: EntidadeTipo;
  entidadeId: string;
  entidadeNome: string;
  dataValidade: string;
  statusDocumento: StatusDocumento;
  camposPendentes: string[];
  resumoExtracao?: string;
  observacoes?: string;
  arquivoUrl?: string;
  storagePath?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExtractionResponse {
  tipoDocumentoDetectado: TipoDocumento;
  entidadePrincipal: EntidadeTipo;
  dataValidadeDocumento: string;
  resumoExtracao: string;
  motorista: {
    presenteNoDocumento: boolean;
    nomeCompleto: string;
    cpf: string;
    cnh: string;
    categoriaCnh: string;
    validadeCnh: string;
    telefone: string;
  };
  proprietario: {
    presenteNoDocumento: boolean;
    nomeCompleto: string;
    cpfCnpj: string;
    contato: string;
  };
  veiculo: {
    presenteNoDocumento: boolean;
    placa: string;
    modelo: string;
    marca: string;
    ano: string;
    renavam: string;
    tipoVeiculo: TipoVeiculo;
    validadeCrlv: string;
  };
  camposNaoIdentificados: string[];
}

export interface PendenciaItem {
  id: string;
  entidadeTipo: EntidadeTipo;
  entidadeId: string;
  entidadeTitulo: string;
  categoria: 'vencido' | 'a_vencer' | 'faltante' | 'campo_pendente';
  descricao: string;
  dataReferencia?: string;
  diasRestantes?: number;
}

export type TipoLancamento = 'receita' | 'despesa' | 'repasse';

export type StatusFinanceiro = 'pago' | 'pendente' | 'atrasado' | 'cancelado';

export interface LancamentoFinanceiro {
  id: string;
  ownerUid: string;
  descricao: string;
  tipo: TipoLancamento;
  categoria: string;
  valor: number;
  dataVencimento: string;
  dataPagamento: string;
  status: StatusFinanceiro;
  proprietarioId: string;
  motoristaId: string;
  veiculoId: string;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CategoriaFinanceira {
  id: string;
  ownerUid: string;
  nome: string;
  tipoPadrao: TipoLancamento;
  descricao: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TabelaOperacao = 'padrao' | 'first_mile_gru';

export type StatusFrete =
  | 'agendado'
  | 'em_transito'
  | 'entregue'
  | 'faturado'
  | 'cancelado';

export interface Frete {
  id: string;
  ownerUid: string;
  cliente: string;
  origem: string;
  destino: string;
  dataSaida: string;
  valorFrete: number;
  valorRepasse: number;
  proprietarioId: string;
  motoristaId: string;
  veiculoId: string;
  status: StatusFrete;
  tabelaOperacao?: TabelaOperacao;
  kmRodado?: number;
  tipoVeiculo?: TipoVeiculo;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TurnoTrabalho = 'dia_completo' | 'meia_diaria' | 'extra';

export type StatusDiaTrabalhado = 'trabalhado' | 'folga' | 'falta' | 'feriado';

export interface DiaTrabalhado {
  id: string;
  ownerUid: string;
  motoristaId: string;
  proprietarioId: string;
  veiculoId: string;
  placa: string;
  data: string;
  rota: string;
  turno: TurnoTrabalho;
  valorDiaria: number;
  status: StatusDiaTrabalhado;
  tabelaOperacao?: TabelaOperacao;
  kmRodado?: number;
  tipoVeiculo?: TipoVeiculo;
  valorCliente?: number;
  lucroEmpresa?: number;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TarifaTabela {
  id: string;
  ownerUid: string;
  tabelaOperacao: TabelaOperacao;
  faixaMin: number;
  faixaMax: number;
  vanCliente: number;
  hrCliente: number;
  vucCliente: number;
  medioCliente: number;
  vanRepasse: number;
  hrRepasse: number;
  vucRepasse: number;
  medioRepasse: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MotoristaAcesso {
  id: string;
  ownerUid: string;
  motoristaId: string;
  driverUid: string;
  motoristaNome: string;
  portalLogin: string;
  authEmail: string;
  ativo: boolean;
  telefoneContato?: string;
  recoveryEmail?: string;
  inviteHash?: string;
  selfRegistered?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MotoristaConvite {
  id: string;
  ownerUid: string;
  motoristaId: string;
  motoristaNome: string;
  telefoneDigits: string;
  telefoneMascarado: string;
  ativo: boolean;
  claimed: boolean;
  claimedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MotoristaLoginRota {
  id: string;
  ownerUid: string;
  motoristaId: string;
  driverUid: string;
  authEmail: string;
  hasRealEmail: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StatusSolicitacaoMotorista = 'pendente' | 'aprovado' | 'recusado';

export interface MotoristaSolicitacao {
  id: string;
  ownerUid: string;
  driverUid: string;
  nomeCompleto: string;
  cpf: string;
  telefone: string;
  telefoneDigits: string;
  placa: string;
  tipoVeiculo: TipoVeiculo;
  cnh?: string;
  chavePix?: string;
  bancoNome?: string;
  pixTitular?: string;
  cep?: string;
  endereco?: string;
  cidadeUf?: string;
  contatoEmergenciaNome?: string;
  contatoEmergenciaTelefone?: string;
  cnhArquivoUrl?: string;
  cnhStoragePath?: string;
  crlvArquivoUrl?: string;
  crlvStoragePath?: string;
  recoveryEmail: string;
  authEmail: string;
  status: StatusSolicitacaoMotorista;
  motoristaId: string;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StatusRecuperacaoMotorista = 'pendente' | 'atendida' | 'cancelada';

export interface MotoristaRecuperacao {
  id: string;
  ownerUid: string;
  motoristaId: string;
  motoristaNome: string;
  telefone: string;
  telefoneDigits: string;
  phoneHash: string;
  inviteHash: string;
  hasRealEmail: boolean;
  status: StatusRecuperacaoMotorista;
  canal: 'whatsapp' | 'email' | 'sms';
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortalConfig {
  id: string;
  ownerUid: string;
  empresaNome: string;
  whatsappCentral: string;
  updatedAt?: unknown;
}

export interface MotoristaExtrato {
  id: string;
  ownerUid: string;
  driverUid: string;
  motoristaId: string;
  origemTipo: 'diaria' | 'frete';
  origemId: string;
  data: string;
  rota: string;
  placa: string;
  kmRodado: number;
  tipoVeiculo: TipoVeiculo;
  turno: '' | TurnoTrabalho;
  status: string;
  valorRepasse: number;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TipoFinancaMotorista = 'despesa' | 'entrada_extra';

export interface MotoristaFinanca {
  id: string;
  driverUid: string;
  motoristaId: string;
  descricao: string;
  tipo: TipoFinancaMotorista;
  categoria: string;
  valor: number;
  data: string;
  pago: boolean;
  observacoes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
