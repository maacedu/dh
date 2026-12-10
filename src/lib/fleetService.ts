import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  computeMotoristaPendingFields,
  computeVeiculoPendingFields,
} from './compliance';
import {
  removeExtratoByOrigem,
  syncMotoristaPortalReferences,
  upsertDiaExtrato,
  upsertFreteExtrato,
  upsertMotoristaConvite,
} from './driverPortalService';
import type {
  CategoriaFinanceira,
  DiaTrabalhado,
  Documento,
  Frete,
  LancamentoFinanceiro,
  Motorista,
  MotoristaAcesso,
  MotoristaExtrato,
  MotoristaRecuperacao,
  MotoristaSolicitacao,
  Proprietario,
  SituacaoCadastral,
  TabelaOperacao,
  TarifaTabela,
  TipoVeiculo,
  Veiculo,
} from '../types/fleet';

function clampMoney(val: number | undefined | null): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, 100000000);
}

function clampSignedMoney(val: number | undefined | null): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num * 100) / 100;
  return Math.max(-100000000, Math.min(rounded, 100000000));
}

function clampKm(val: number | undefined | null): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, 100000);
}

function normalizeTabelaOperacao(val: unknown): TabelaOperacao | undefined {
  return val === 'padrao' || val === 'first_mile_gru' ? val : undefined;
}

function normalizeTipoVeiculo(val: unknown): TipoVeiculo {
  return val === 'Van' || val === 'HR' || val === 'VUC' || val === 'Médio' ? val : '';
}

function clip(val: string | undefined | null, max: number): string {
  return (val || '').trim().slice(0, max);
}

function generateDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function subscribeFleetData(
  uid: string,
  isAdminUser: boolean,
  callbacks: {
    onProprietarios: (items: Proprietario[]) => void;
    onMotoristas: (items: Motorista[]) => void;
    onVeiculos: (items: Veiculo[]) => void;
    onDocumentos: (items: Documento[]) => void;
    onFinanceiro?: (items: LancamentoFinanceiro[]) => void;
    onCategoriasFinanceiras?: (items: CategoriaFinanceira[]) => void;
    onFretes?: (items: Frete[]) => void;
    onDiasTrabalhados?: (items: DiaTrabalhado[]) => void;
    onTarifasTabela?: (items: TarifaTabela[]) => void;
    onMotoristaAcessos?: (items: MotoristaAcesso[]) => void;
    onMotoristaExtratos?: (items: MotoristaExtrato[]) => void;
    onMotoristaSolicitacoes?: (items: MotoristaSolicitacao[]) => void;
    onMotoristaRecuperacoes?: (items: MotoristaRecuperacao[]) => void;
    onError: (err: Error) => void;
  }
): Unsubscribe {
  const QUERY_BOUND = 2000;

  const propQuery = isAdminUser
    ? query(collection(db, 'proprietarios'), limit(QUERY_BOUND))
    : query(collection(db, 'proprietarios'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const motQuery = isAdminUser
    ? query(collection(db, 'motoristas'), limit(QUERY_BOUND))
    : query(collection(db, 'motoristas'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const veiQuery = isAdminUser
    ? query(collection(db, 'veiculos'), limit(QUERY_BOUND))
    : query(collection(db, 'veiculos'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const docQuery = isAdminUser
    ? query(collection(db, 'documentos'), limit(QUERY_BOUND))
    : query(collection(db, 'documentos'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const finQuery = isAdminUser
    ? query(collection(db, 'financeiro'), limit(QUERY_BOUND))
    : query(collection(db, 'financeiro'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const catQuery = isAdminUser
    ? query(collection(db, 'categorias_financeiras'), limit(500))
    : query(collection(db, 'categorias_financeiras'), where('ownerUid', '==', uid), limit(500));

  const freteQuery = isAdminUser
    ? query(collection(db, 'fretes'), limit(QUERY_BOUND))
    : query(collection(db, 'fretes'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const diasQuery = isAdminUser
    ? query(collection(db, 'dias_trabalhados'), limit(QUERY_BOUND))
    : query(collection(db, 'dias_trabalhados'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const tarifasQuery = isAdminUser
    ? query(collection(db, 'tarifas_tabela'), limit(500))
    : query(collection(db, 'tarifas_tabela'), where('ownerUid', '==', uid), limit(500));

  const acessosQuery = isAdminUser
    ? query(collection(db, 'motorista_acessos'), limit(QUERY_BOUND))
    : query(collection(db, 'motorista_acessos'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const extratosQuery = isAdminUser
    ? query(collection(db, 'motorista_extratos'), limit(QUERY_BOUND))
    : query(collection(db, 'motorista_extratos'), where('ownerUid', '==', uid), limit(QUERY_BOUND));

  const solicitacoesQuery = isAdminUser
    ? query(collection(db, 'motorista_solicitacoes'), limit(500))
    : query(collection(db, 'motorista_solicitacoes'), where('ownerUid', '==', uid), limit(500));

  const recuperacoesQuery = isAdminUser
    ? query(collection(db, 'motorista_recuperacoes'), limit(500))
    : query(collection(db, 'motorista_recuperacoes'), where('ownerUid', '==', uid), limit(500));

  const unsub1 = onSnapshot(
    propQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Proprietario);
      list.sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR'));
      callbacks.onProprietarios(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'proprietarios');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub2 = onSnapshot(
    motQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Motorista);
      list.sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR'));
      callbacks.onMotoristas(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motoristas');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub3 = onSnapshot(
    veiQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Veiculo);
      list.sort((a, b) => a.placa.localeCompare(b.placa, 'pt-BR'));
      callbacks.onVeiculos(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'veiculos');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub4 = onSnapshot(
    docQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Documento);
      callbacks.onDocumentos(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'documentos');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub5 = onSnapshot(
    finQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as LancamentoFinanceiro);
      list.sort((a, b) => (b.dataVencimento || '').localeCompare(a.dataVencimento || ''));
      callbacks.onFinanceiro?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'financeiro');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub6 = onSnapshot(
    catQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CategoriaFinanceira);
      list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      callbacks.onCategoriasFinanceiras?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'categorias_financeiras');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub7 = onSnapshot(
    freteQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Frete);
      list.sort((a, b) => (b.dataSaida || '').localeCompare(a.dataSaida || ''));
      callbacks.onFretes?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'fretes');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub8 = onSnapshot(
    diasQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DiaTrabalhado);
      list.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
      callbacks.onDiasTrabalhados?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'dias_trabalhados');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub9 = onSnapshot(
    tarifasQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as TarifaTabela);
      list.sort((a, b) => a.faixaMin - b.faixaMin);
      callbacks.onTarifasTabela?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'tarifas_tabela');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub10 = onSnapshot(
    acessosQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaAcesso);
      list.sort((a, b) => a.motoristaNome.localeCompare(b.motoristaNome, 'pt-BR'));
      callbacks.onMotoristaAcessos?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motorista_acessos');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub11 = onSnapshot(
    extratosQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaExtrato);
      list.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
      callbacks.onMotoristaExtratos?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motorista_extratos');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub12 = onSnapshot(
    solicitacoesQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaSolicitacao);
      list.sort((a, b) => {
        if (a.status === 'pendente' && b.status !== 'pendente') return -1;
        if (a.status !== 'pendente' && b.status === 'pendente') return 1;
        return a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR');
      });
      callbacks.onMotoristaSolicitacoes?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motorista_solicitacoes');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  const unsub13 = onSnapshot(
    recuperacoesQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MotoristaRecuperacao);
      list.sort((a, b) => {
        if (a.status === 'pendente' && b.status !== 'pendente') return -1;
        if (a.status !== 'pendente' && b.status === 'pendente') return 1;
        return a.motoristaNome.localeCompare(b.motoristaNome, 'pt-BR');
      });
      callbacks.onMotoristaRecuperacoes?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'motorista_recuperacoes');
      } catch (e) {
        callbacks.onError(e as Error);
      }
    }
  );

  return () => {
    unsub1();
    unsub2();
    unsub3();
    unsub4();
    unsub5();
    unsub6();
    unsub7();
    unsub8();
    unsub9();
    unsub10();
    unsub11();
    unsub12();
    unsub13();
  };
}

export async function createProprietario(
  uid: string,
  input: Omit<Proprietario, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `proprietarios/${id}`;
  try {
    await setDoc(doc(db, 'proprietarios', id), {
      ownerUid: uid,
      nomeCompleto: clip(input.nomeCompleto, 200) || 'Proprietário Sem Nome',
      cpfCnpj: clip(input.cpfCnpj, 32),
      contato: clip(input.contato, 120),
      situacaoCadastral: input.situacaoCadastral,
      observacoes: clip(input.observacoes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProprietario(
  id: string,
  patch: Partial<Pick<Proprietario, 'nomeCompleto' | 'cpfCnpj' | 'contato' | 'situacaoCadastral' | 'observacoes'>>
): Promise<void> {
  const path = `proprietarios/${id}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.nomeCompleto !== undefined) {
    clean.nomeCompleto = clip(patch.nomeCompleto, 200) || 'Proprietário Sem Nome';
  }
  if (patch.cpfCnpj !== undefined) clean.cpfCnpj = clip(patch.cpfCnpj, 32);
  if (patch.contato !== undefined) clean.contato = clip(patch.contato, 120);
  if (patch.situacaoCadastral !== undefined) clean.situacaoCadastral = patch.situacaoCadastral;
  if (patch.observacoes !== undefined) clean.observacoes = clip(patch.observacoes, 500);

  try {
    await updateDoc(doc(db, 'proprietarios', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProprietario(id: string): Promise<void> {
  const path = `proprietarios/${id}`;
  try {
    await deleteDoc(doc(db, 'proprietarios', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteProprietarioCascade(
  id: string,
  linkedMotoristas: Motorista[],
  linkedVeiculos: Veiculo[]
): Promise<void> {
  const path = `proprietarios/${id}`;
  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const m of linkedMotoristas) {
      ops.push((batch) =>
        batch.update(doc(db, 'motoristas', m.id), {
          proprietarioId: '',
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const v of linkedVeiculos) {
      ops.push((batch) =>
        batch.update(doc(db, 'veiculos', v.id), {
          proprietarioId: '',
          updatedAt: serverTimestamp(),
        })
      );
    }
    ops.push((batch) => batch.delete(doc(db, 'proprietarios', id)));

    const CHUNK = 450;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        op(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncProprietarioMotoristasBatch(
  ownerId: string,
  motoristas: Motorista[],
  selectedIds: string[]
): Promise<void> {
  const selectedSet = new Set(selectedIds);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const m of motoristas) {
    const shouldBeLinked = selectedSet.has(m.id);
    const isCurrentlyLinked = m.proprietarioId === ownerId;
    if (shouldBeLinked && !isCurrentlyLinked) {
      ops.push((batch) =>
        batch.update(doc(db, 'motoristas', m.id), {
          proprietarioId: clip(ownerId, 128),
          updatedAt: serverTimestamp(),
        })
      );
    } else if (!shouldBeLinked && isCurrentlyLinked) {
      ops.push((batch) =>
        batch.update(doc(db, 'motoristas', m.id), {
          proprietarioId: '',
          updatedAt: serverTimestamp(),
        })
      );
    }
  }
  if (ops.length === 0) return;

  const CHUNK = 450;
  try {
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        op(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `proprietarios/${ownerId}`);
  }
}

export async function createMotorista(
  uid: string,
  input: Omit<Motorista, 'id' | 'ownerUid' | 'camposPendentes' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `motoristas/${id}`;
  const nowIso = new Date().toISOString().slice(0, 19) + 'Z';
  const payload = {
    ownerUid: uid,
    nomeCompleto: clip(input.nomeCompleto, 200) || 'Motorista Sem Nome',
    cpf: clip(input.cpf, 20),
    cnh: clip(input.cnh, 30),
    categoriaCnh: clip(input.categoriaCnh, 10).toUpperCase(),
    validadeCnh: clip(input.validadeCnh, 20),
    telefone: clip(input.telefone, 40),
    placa: clip(input.placa, 16).toUpperCase(),
    tipoVeiculo: normalizeTipoVeiculo(input.tipoVeiculo),
    proprietarioId: clip(input.proprietarioId, 128),
    situacaoCadastral: input.situacaoCadastral,
    observacoes: clip(input.observacoes, 500),
    rotaPadrao: clip(input.rotaPadrao, 160),
    kmPadrao: clampKm(input.kmPadrao),
    valorDiariaPadrao: Math.min(clampMoney(input.valorDiariaPadrao), 1000000),
    chavePix: clip(input.chavePix, 140),
    bancoNome: clip(input.bancoNome, 80),
    pixTitular: clip(input.pixTitular, 140),
    cep: clip(input.cep, 16),
    endereco: clip(input.endereco, 220),
    cidadeUf: clip(input.cidadeUf, 80),
    contatoEmergenciaNome: clip(input.contatoEmergenciaNome, 120),
    contatoEmergenciaTelefone: clip(input.contatoEmergenciaTelefone, 40),
    motivoDeclinio: input.situacaoCadastral === 'declinio' ? clip(input.motivoDeclinio, 300) : '',
    statusAtualizadoEm: nowIso,
  };
  const camposPendentes = computeMotoristaPendingFields(payload).slice(0, 15);

  try {
    await setDoc(doc(db, 'motoristas', id), {
      ...payload,
      camposPendentes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void upsertMotoristaConvite(
      uid,
      {
        id,
        nomeCompleto: payload.nomeCompleto,
        cpf: payload.cpf,
        telefone: payload.telefone,
      },
      { ativo: true }
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function importMotoristasBatch(
  uid: string,
  items: Array<Omit<Motorista, 'id' | 'ownerUid' | 'camposPendentes' | 'createdAt' | 'updatedAt'>>
): Promise<number> {
  if (items.length === 0) return 0;
  const nowIso = new Date().toISOString().slice(0, 19) + 'Z';
  const prepared: Array<{ id: string; data: Record<string, unknown>; invite: Pick<Motorista, 'id' | 'nomeCompleto' | 'cpf' | 'telefone'> }> = [];

  for (const input of items) {
    const id = generateDocId();
    const payload = {
      ownerUid: uid,
      nomeCompleto: clip(input.nomeCompleto, 200) || 'Motorista Sem Nome',
      cpf: clip(input.cpf, 20),
      cnh: clip(input.cnh, 30),
      categoriaCnh: clip(input.categoriaCnh, 10).toUpperCase(),
      validadeCnh: clip(input.validadeCnh, 20),
      telefone: clip(input.telefone, 40),
      placa: clip(input.placa, 16).toUpperCase(),
      tipoVeiculo: normalizeTipoVeiculo(input.tipoVeiculo),
      proprietarioId: clip(input.proprietarioId, 128),
      situacaoCadastral: input.situacaoCadastral,
      observacoes: clip(input.observacoes, 500),
      rotaPadrao: clip(input.rotaPadrao, 160),
      kmPadrao: clampKm(input.kmPadrao),
      valorDiariaPadrao: Math.min(clampMoney(input.valorDiariaPadrao), 1000000),
      chavePix: clip(input.chavePix, 140),
      bancoNome: clip(input.bancoNome, 80),
      pixTitular: clip(input.pixTitular, 140),
      cep: clip(input.cep, 16),
      endereco: clip(input.endereco, 220),
      cidadeUf: clip(input.cidadeUf, 80),
      contatoEmergenciaNome: clip(input.contatoEmergenciaNome, 120),
      contatoEmergenciaTelefone: clip(input.contatoEmergenciaTelefone, 40),
      motivoDeclinio: input.situacaoCadastral === 'declinio' ? clip(input.motivoDeclinio, 300) : '',
      statusAtualizadoEm: nowIso,
    };
    const camposPendentes = computeMotoristaPendingFields(payload).slice(0, 15);
    prepared.push({
      id,
      data: {
        ...payload,
        camposPendentes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      invite: {
        id,
        nomeCompleto: payload.nomeCompleto,
        cpf: payload.cpf,
        telefone: payload.telefone,
      },
    });
  }

  const CHUNK = 400;
  try {
    for (let i = 0; i < prepared.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const item of prepared.slice(i, i + CHUNK)) {
        batch.set(doc(db, 'motoristas', item.id), item.data);
      }
      await batch.commit();
    }
    for (const item of prepared) {
      void upsertMotoristaConvite(uid, item.invite, { ativo: true });
    }
    return prepared.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'motoristas');
  }
}

export async function updateMotorista(
  id: string,
  current: Motorista,
  patch: Partial<
    Pick<
      Motorista,
      | 'nomeCompleto'
      | 'cpf'
      | 'cnh'
      | 'categoriaCnh'
      | 'validadeCnh'
      | 'telefone'
      | 'placa'
      | 'tipoVeiculo'
      | 'proprietarioId'
      | 'situacaoCadastral'
      | 'observacoes'
      | 'rotaPadrao'
      | 'kmPadrao'
      | 'valorDiariaPadrao'
      | 'chavePix'
      | 'bancoNome'
      | 'pixTitular'
      | 'cep'
      | 'endereco'
      | 'cidadeUf'
      | 'contatoEmergenciaNome'
      | 'contatoEmergenciaTelefone'
      | 'motivoDeclinio'
    >
  >
): Promise<void> {
  const path = `motoristas/${id}`;
  const statusChanged =
    patch.situacaoCadastral !== undefined &&
    patch.situacaoCadastral !== current.situacaoCadastral;
  const nextStatusTimestamp = statusChanged
    ? new Date().toISOString().slice(0, 19) + 'Z'
    : current.statusAtualizadoEm || '';

  const nextSituacao = patch.situacaoCadastral ?? current.situacaoCadastral;
  const nextMotivoDeclinio =
    nextSituacao === 'declinio'
      ? clip(
          patch.motivoDeclinio !== undefined ? patch.motivoDeclinio : current.motivoDeclinio,
          300
        )
      : '';

  const merged: Motorista = {
    ...current,
    ...patch,
    nomeCompleto:
      patch.nomeCompleto !== undefined
        ? clip(patch.nomeCompleto, 200) || current.nomeCompleto
        : current.nomeCompleto,
    cpf: patch.cpf !== undefined ? clip(patch.cpf, 20) : current.cpf,
    cnh: patch.cnh !== undefined ? clip(patch.cnh, 30) : current.cnh,
    categoriaCnh:
      patch.categoriaCnh !== undefined
        ? clip(patch.categoriaCnh, 10).toUpperCase()
        : current.categoriaCnh,
    validadeCnh: patch.validadeCnh !== undefined ? clip(patch.validadeCnh, 20) : current.validadeCnh,
    telefone: patch.telefone !== undefined ? clip(patch.telefone, 40) : current.telefone,
    placa:
      patch.placa !== undefined
        ? clip(patch.placa, 16).toUpperCase()
        : (current.placa || ''),
    tipoVeiculo:
      patch.tipoVeiculo !== undefined
        ? normalizeTipoVeiculo(patch.tipoVeiculo)
        : normalizeTipoVeiculo(current.tipoVeiculo),
    proprietarioId:
      patch.proprietarioId !== undefined ? clip(patch.proprietarioId, 128) : current.proprietarioId,
    observacoes: patch.observacoes !== undefined ? clip(patch.observacoes, 500) : current.observacoes || '',
    rotaPadrao:
      patch.rotaPadrao !== undefined ? clip(patch.rotaPadrao, 160) : current.rotaPadrao || '',
    kmPadrao:
      patch.kmPadrao !== undefined ? clampKm(patch.kmPadrao) : clampKm(current.kmPadrao),
    valorDiariaPadrao:
      patch.valorDiariaPadrao !== undefined
        ? Math.min(clampMoney(patch.valorDiariaPadrao), 1000000)
        : Math.min(clampMoney(current.valorDiariaPadrao), 1000000),
    chavePix: patch.chavePix !== undefined ? clip(patch.chavePix, 140) : current.chavePix || '',
    bancoNome: patch.bancoNome !== undefined ? clip(patch.bancoNome, 80) : current.bancoNome || '',
    pixTitular: patch.pixTitular !== undefined ? clip(patch.pixTitular, 140) : current.pixTitular || '',
    cep: patch.cep !== undefined ? clip(patch.cep, 16) : current.cep || '',
    endereco: patch.endereco !== undefined ? clip(patch.endereco, 220) : current.endereco || '',
    cidadeUf: patch.cidadeUf !== undefined ? clip(patch.cidadeUf, 80) : current.cidadeUf || '',
    contatoEmergenciaNome:
      patch.contatoEmergenciaNome !== undefined
        ? clip(patch.contatoEmergenciaNome, 120)
        : current.contatoEmergenciaNome || '',
    contatoEmergenciaTelefone:
      patch.contatoEmergenciaTelefone !== undefined
        ? clip(patch.contatoEmergenciaTelefone, 40)
        : current.contatoEmergenciaTelefone || '',
    motivoDeclinio: nextMotivoDeclinio,
    statusAtualizadoEm: nextStatusTimestamp,
  };
  const camposPendentes = computeMotoristaPendingFields(merged).slice(0, 15);

  try {
    await updateDoc(doc(db, 'motoristas', id), {
      nomeCompleto: merged.nomeCompleto,
      cpf: merged.cpf,
      cnh: merged.cnh,
      categoriaCnh: merged.categoriaCnh,
      validadeCnh: merged.validadeCnh,
      telefone: merged.telefone,
      placa: merged.placa || '',
      tipoVeiculo: merged.tipoVeiculo || '',
      proprietarioId: merged.proprietarioId,
      situacaoCadastral: merged.situacaoCadastral,
      observacoes: merged.observacoes || '',
      rotaPadrao: merged.rotaPadrao || '',
      kmPadrao: merged.kmPadrao ?? 0,
      valorDiariaPadrao: merged.valorDiariaPadrao ?? 0,
      chavePix: merged.chavePix || '',
      bancoNome: merged.bancoNome || '',
      pixTitular: merged.pixTitular || '',
      cep: merged.cep || '',
      endereco: merged.endereco || '',
      cidadeUf: merged.cidadeUf || '',
      contatoEmergenciaNome: merged.contatoEmergenciaNome || '',
      contatoEmergenciaTelefone: merged.contatoEmergenciaTelefone || '',
      motivoDeclinio: nextMotivoDeclinio,
      statusAtualizadoEm: nextStatusTimestamp,
      camposPendentes,
      updatedAt: serverTimestamp(),
    });
    if (current.ownerUid) {
      void syncMotoristaPortalReferences(current, merged);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMotorista(id: string): Promise<void> {
  const path = `motoristas/${id}`;
  try {
    await deleteDoc(doc(db, 'motoristas', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteMotoristaCascade(
  id: string,
  linkedVeiculos: Veiculo[],
  validPropIds: Set<string>
): Promise<void> {
  const path = `motoristas/${id}`;
  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const v of linkedVeiculos) {
      ops.push((batch) =>
        batch.update(doc(db, 'veiculos', v.id), {
          motoristaId: '',
          proprietarioId:
            v.proprietarioId && validPropIds.has(v.proprietarioId) ? v.proprietarioId : '',
          updatedAt: serverTimestamp(),
        })
      );
    }
    ops.push((batch) => batch.delete(doc(db, 'motoristas', id)));

    const CHUNK = 450;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        op(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createVeiculo(
  uid: string,
  input: Omit<Veiculo, 'id' | 'ownerUid' | 'camposPendentes' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `veiculos/${id}`;
  const validTipo: TipoVeiculo = ['Van', 'HR', 'VUC', 'Médio'].includes(input.tipoVeiculo)
    ? input.tipoVeiculo
    : '';
  const payload = {
    ownerUid: uid,
    placa: clip(input.placa, 16).toUpperCase() || 'SEM PLACA',
    modelo: clip(input.modelo, 120),
    marca: clip(input.marca, 80),
    ano: clip(input.ano, 12),
    renavam: clip(input.renavam, 30),
    tipoVeiculo: validTipo,
    proprietarioId: clip(input.proprietarioId, 128),
    motoristaId: clip(input.motoristaId, 128),
    validadeCrlv: clip(input.validadeCrlv, 20),
    situacaoCadastral: input.situacaoCadastral,
    observacoes: clip(input.observacoes, 500),
  };
  const camposPendentes = computeVeiculoPendingFields(payload).slice(0, 15);

  try {
    await setDoc(doc(db, 'veiculos', id), {
      ...payload,
      camposPendentes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVeiculo(
  id: string,
  current: Veiculo,
  patch: Partial<
    Pick<
      Veiculo,
      | 'placa'
      | 'modelo'
      | 'marca'
      | 'ano'
      | 'renavam'
      | 'tipoVeiculo'
      | 'proprietarioId'
      | 'motoristaId'
      | 'validadeCrlv'
      | 'situacaoCadastral'
      | 'observacoes'
    >
  >
): Promise<void> {
  const path = `veiculos/${id}`;
  const nextTipo =
    patch.tipoVeiculo !== undefined
      ? (['', 'Van', 'HR', 'VUC', 'Médio'].includes(patch.tipoVeiculo)
          ? patch.tipoVeiculo
          : '')
      : current.tipoVeiculo;

  const merged: Veiculo = {
    ...current,
    ...patch,
    placa:
      patch.placa !== undefined
        ? clip(patch.placa, 16).toUpperCase() || current.placa
        : current.placa,
    modelo: patch.modelo !== undefined ? clip(patch.modelo, 120) : current.modelo,
    marca: patch.marca !== undefined ? clip(patch.marca, 80) : current.marca,
    ano: patch.ano !== undefined ? clip(patch.ano, 12) : current.ano,
    renavam: patch.renavam !== undefined ? clip(patch.renavam, 30) : current.renavam,
    tipoVeiculo: nextTipo,
    proprietarioId:
      patch.proprietarioId !== undefined ? clip(patch.proprietarioId, 128) : current.proprietarioId,
    motoristaId:
      patch.motoristaId !== undefined ? clip(patch.motoristaId, 128) : current.motoristaId,
    validadeCrlv:
      patch.validadeCrlv !== undefined ? clip(patch.validadeCrlv, 20) : current.validadeCrlv,
    observacoes: patch.observacoes !== undefined ? clip(patch.observacoes, 500) : current.observacoes || '',
  };
  const camposPendentes = computeVeiculoPendingFields(merged).slice(0, 15);

  try {
    await updateDoc(doc(db, 'veiculos', id), {
      placa: merged.placa,
      modelo: merged.modelo,
      marca: merged.marca,
      ano: merged.ano,
      renavam: merged.renavam,
      tipoVeiculo: merged.tipoVeiculo,
      proprietarioId: merged.proprietarioId,
      motoristaId: merged.motoristaId,
      validadeCrlv: merged.validadeCrlv,
      situacaoCadastral: merged.situacaoCadastral,
      observacoes: merged.observacoes || '',
      camposPendentes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVeiculo(id: string): Promise<void> {
  const path = `veiculos/${id}`;
  try {
    await deleteDoc(doc(db, 'veiculos', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDocumento(
  uid: string,
  input: Omit<Documento, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `documentos/${id}`;
  try {
    await setDoc(doc(db, 'documentos', id), {
      ownerUid: uid,
      tipoDocumento: input.tipoDocumento,
      nomeArquivo: clip(input.nomeArquivo, 200) || 'documento',
      mimeType: clip(input.mimeType, 100) || 'application/octet-stream',
      entidadeTipo: input.entidadeTipo,
      entidadeId: clip(input.entidadeId, 128),
      entidadeNome: clip(input.entidadeNome, 200),
      dataValidade: clip(input.dataValidade, 20),
      statusDocumento: input.statusDocumento,
      camposPendentes: (input.camposPendentes || []).map((c) => clip(c, 60)).slice(0, 15),
      resumoExtracao: clip(input.resumoExtracao, 600),
      observacoes: clip(input.observacoes, 500),
      ...(input.arquivoUrl ? { arquivoUrl: clip(input.arquivoUrl, 1200) } : {}),
      ...(input.storagePath ? { storagePath: clip(input.storagePath, 300) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDocumento(
  id: string,
  patch: Partial<Pick<Documento, 'dataValidade' | 'statusDocumento' | 'observacoes' | 'tipoDocumento'>>
): Promise<void> {
  const path = `documentos/${id}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.dataValidade !== undefined) clean.dataValidade = clip(patch.dataValidade, 20);
  if (patch.statusDocumento !== undefined) clean.statusDocumento = patch.statusDocumento;
  if (patch.observacoes !== undefined) clean.observacoes = clip(patch.observacoes, 500);
  if (patch.tipoDocumento !== undefined) clean.tipoDocumento = patch.tipoDocumento;

  try {
    await updateDoc(doc(db, 'documentos', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDocumento(id: string): Promise<void> {
  const path = `documentos/${id}`;
  try {
    await deleteDoc(doc(db, 'documentos', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateSituacaoByEntity(
  entidadeTipo: 'motorista' | 'veiculo' | 'proprietario',
  id: string,
  situacao: SituacaoCadastral,
  motivoDeclinio?: string
): Promise<void> {
  const collectionName =
    entidadeTipo === 'motorista'
      ? 'motoristas'
      : entidadeTipo === 'veiculo'
        ? 'veiculos'
        : 'proprietarios';
  const path = `${collectionName}/${id}`;
  try {
    await updateDoc(doc(db, collectionName, id), {
      situacaoCadastral: situacao,
      ...(entidadeTipo === 'motorista'
        ? {
            statusAtualizadoEm: new Date().toISOString().slice(0, 19) + 'Z',
            motivoDeclinio: situacao === 'declinio' ? clip(motivoDeclinio, 300) : '',
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createLancamentoFinanceiro(
  uid: string,
  input: Omit<LancamentoFinanceiro, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `financeiro/${id}`;
  try {
    await setDoc(doc(db, 'financeiro', id), {
      ownerUid: uid,
      descricao: clip(input.descricao, 200) || 'Lançamento Financeiro',
      tipo: input.tipo,
      categoria: clip(input.categoria, 80) || 'Outro',
      valor: clampMoney(input.valor),
      dataVencimento: clip(input.dataVencimento, 20),
      dataPagamento: clip(input.dataPagamento, 20),
      status: input.status,
      proprietarioId: clip(input.proprietarioId, 128),
      motoristaId: clip(input.motoristaId, 128),
      veiculoId: clip(input.veiculoId, 128),
      observacoes: clip(input.observacoes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLancamentoFinanceiro(
  id: string,
  patch: Partial<
    Pick<
      LancamentoFinanceiro,
      | 'descricao'
      | 'tipo'
      | 'categoria'
      | 'valor'
      | 'dataVencimento'
      | 'dataPagamento'
      | 'status'
      | 'proprietarioId'
      | 'motoristaId'
      | 'veiculoId'
      | 'observacoes'
    >
  >
): Promise<void> {
  const path = `financeiro/${id}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.descricao !== undefined) {
    clean.descricao = clip(patch.descricao, 200) || 'Lançamento Financeiro';
  }
  if (patch.tipo !== undefined) clean.tipo = patch.tipo;
  if (patch.categoria !== undefined) clean.categoria = clip(patch.categoria, 80) || 'Outro';
  if (patch.valor !== undefined) clean.valor = clampMoney(patch.valor);
  if (patch.dataVencimento !== undefined) clean.dataVencimento = clip(patch.dataVencimento, 20);
  if (patch.dataPagamento !== undefined) clean.dataPagamento = clip(patch.dataPagamento, 20);
  if (patch.status !== undefined) clean.status = patch.status;
  if (patch.proprietarioId !== undefined) clean.proprietarioId = clip(patch.proprietarioId, 128);
  if (patch.motoristaId !== undefined) clean.motoristaId = clip(patch.motoristaId, 128);
  if (patch.veiculoId !== undefined) clean.veiculoId = clip(patch.veiculoId, 128);
  if (patch.observacoes !== undefined) clean.observacoes = clip(patch.observacoes, 500);

  try {
    await updateDoc(doc(db, 'financeiro', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLancamentoFinanceiro(id: string): Promise<void> {
  const path = `financeiro/${id}`;
  try {
    await deleteDoc(doc(db, 'financeiro', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCategoriaFinanceira(
  uid: string,
  input: Omit<CategoriaFinanceira, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `categorias_financeiras/${id}`;
  try {
    await setDoc(doc(db, 'categorias_financeiras', id), {
      ownerUid: uid,
      nome: clip(input.nome, 80) || 'Nova Categoria',
      tipoPadrao: input.tipoPadrao,
      descricao: clip(input.descricao, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCategoriaFinanceira(id: string): Promise<void> {
  const path = `categorias_financeiras/${id}`;
  try {
    await deleteDoc(doc(db, 'categorias_financeiras', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFrete(
  uid: string,
  input: Omit<Frete, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `fretes/${id}`;
  const validTabela = normalizeTabelaOperacao(input.tabelaOperacao);
  const validTipo = normalizeTipoVeiculo(input.tipoVeiculo);
  try {
    await setDoc(doc(db, 'fretes', id), {
      ownerUid: uid,
      cliente: clip(input.cliente, 160) || 'Cliente não informado',
      origem: clip(input.origem, 120),
      destino: clip(input.destino, 120),
      dataSaida: clip(input.dataSaida, 20),
      valorFrete: clampMoney(input.valorFrete),
      valorRepasse: clampMoney(input.valorRepasse),
      proprietarioId: clip(input.proprietarioId, 128),
      motoristaId: clip(input.motoristaId, 128),
      veiculoId: clip(input.veiculoId, 128),
      status: input.status,
      ...(validTabela ? { tabelaOperacao: validTabela } : {}),
      ...(input.kmRodado !== undefined ? { kmRodado: clampKm(input.kmRodado) } : {}),
      ...(validTipo ? { tipoVeiculo: validTipo } : {}),
      observacoes: clip(input.observacoes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (clip(input.motoristaId, 128)) {
      let veiPlaca = '';
      let veiTipo: TipoVeiculo = validTipo;
      if (clip(input.veiculoId, 128)) {
        try {
          const vSnap = await getDoc(doc(db, 'veiculos', clip(input.veiculoId, 128)));
          if (vSnap.exists()) {
            const vData = vSnap.data() as Veiculo;
            veiPlaca = vData.placa || '';
            if (!veiTipo) veiTipo = normalizeTipoVeiculo(vData.tipoVeiculo);
          }
        } catch {
          // ignore
        }
      }
      await upsertFreteExtrato(uid, {
        id,
        motoristaId: clip(input.motoristaId, 128),
        origem: clip(input.origem, 120),
        destino: clip(input.destino, 120),
        dataSaida: clip(input.dataSaida, 20),
        placa: veiPlaca,
        kmRodado: input.kmRodado,
        tipoVeiculo: veiTipo,
        status: input.status,
        valorRepasse: clampMoney(input.valorRepasse),
        observacoes: clip(input.observacoes, 500),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFrete(
  id: string,
  patch: Partial<
    Pick<
      Frete,
      | 'cliente'
      | 'origem'
      | 'destino'
      | 'dataSaida'
      | 'valorFrete'
      | 'valorRepasse'
      | 'proprietarioId'
      | 'motoristaId'
      | 'veiculoId'
      | 'status'
      | 'tabelaOperacao'
      | 'kmRodado'
      | 'tipoVeiculo'
      | 'observacoes'
    >
  >
): Promise<void> {
  const path = `fretes/${id}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.cliente !== undefined) clean.cliente = clip(patch.cliente, 160) || 'Cliente';
  if (patch.origem !== undefined) clean.origem = clip(patch.origem, 120);
  if (patch.destino !== undefined) clean.destino = clip(patch.destino, 120);
  if (patch.dataSaida !== undefined) clean.dataSaida = clip(patch.dataSaida, 20);
  if (patch.valorFrete !== undefined) clean.valorFrete = clampMoney(patch.valorFrete);
  if (patch.valorRepasse !== undefined) clean.valorRepasse = clampMoney(patch.valorRepasse);
  if (patch.proprietarioId !== undefined) clean.proprietarioId = clip(patch.proprietarioId, 128);
  if (patch.motoristaId !== undefined) clean.motoristaId = clip(patch.motoristaId, 128);
  if (patch.veiculoId !== undefined) clean.veiculoId = clip(patch.veiculoId, 128);
  if (patch.status !== undefined) clean.status = patch.status;
  if (patch.tabelaOperacao !== undefined) {
    const validTabela = normalizeTabelaOperacao(patch.tabelaOperacao);
    if (validTabela) clean.tabelaOperacao = validTabela;
  }
  if (patch.kmRodado !== undefined) clean.kmRodado = clampKm(patch.kmRodado);
  if (patch.tipoVeiculo !== undefined) clean.tipoVeiculo = normalizeTipoVeiculo(patch.tipoVeiculo);
  if (patch.observacoes !== undefined) clean.observacoes = clip(patch.observacoes, 500);

  try {
    await updateDoc(doc(db, 'fretes', id), clean);
    try {
      const fSnap = await getDoc(doc(db, 'fretes', id));
      if (fSnap.exists()) {
        const fData = fSnap.data() as Frete;
        let veiPlaca = '';
        let veiTipo: TipoVeiculo = normalizeTipoVeiculo(fData.tipoVeiculo);
        if (fData.veiculoId) {
          try {
            const vSnap = await getDoc(doc(db, 'veiculos', fData.veiculoId));
            if (vSnap.exists()) {
              const vData = vSnap.data() as Veiculo;
              veiPlaca = vData.placa || '';
              if (!veiTipo) veiTipo = normalizeTipoVeiculo(vData.tipoVeiculo);
            }
          } catch {
            // ignore
          }
        }
        await upsertFreteExtrato(fData.ownerUid, {
          id,
          motoristaId: fData.motoristaId || '',
          origem: fData.origem || '',
          destino: fData.destino || '',
          dataSaida: fData.dataSaida || '',
          placa: veiPlaca,
          kmRodado: fData.kmRodado,
          tipoVeiculo: veiTipo,
          status: fData.status,
          valorRepasse: fData.valorRepasse,
          observacoes: fData.observacoes,
        });
      }
    } catch {
      // ignore non-fatal sync error
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFrete(id: string): Promise<void> {
  const path = `fretes/${id}`;
  try {
    await deleteDoc(doc(db, 'fretes', id));
    await removeExtratoByOrigem('frete', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDiaTrabalhado(
  uid: string,
  input: Omit<DiaTrabalhado, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId();
  const path = `dias_trabalhados/${id}`;
  const validTabela = normalizeTabelaOperacao(input.tabelaOperacao);
  const validTipo = normalizeTipoVeiculo(input.tipoVeiculo);
  try {
    await setDoc(doc(db, 'dias_trabalhados', id), {
      ownerUid: uid,
      motoristaId: clip(input.motoristaId, 128),
      proprietarioId: clip(input.proprietarioId, 128),
      veiculoId: clip(input.veiculoId, 128),
      placa: clip(input.placa, 16).toUpperCase(),
      data: clip(input.data, 20),
      rota: clip(input.rota, 160),
      turno: input.turno,
      valorDiaria: clampMoney(input.valorDiaria),
      status: input.status,
      ...(validTabela ? { tabelaOperacao: validTabela } : {}),
      ...(input.kmRodado !== undefined ? { kmRodado: clampKm(input.kmRodado) } : {}),
      ...(validTipo ? { tipoVeiculo: validTipo } : {}),
      ...(input.valorCliente !== undefined ? { valorCliente: clampMoney(input.valorCliente) } : {}),
      ...(input.lucroEmpresa !== undefined
        ? { lucroEmpresa: clampSignedMoney(input.lucroEmpresa) }
        : {}),
      observacoes: clip(input.observacoes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await upsertDiaExtrato(uid, {
      id,
      motoristaId: clip(input.motoristaId, 128),
      data: clip(input.data, 20),
      rota: clip(input.rota, 160),
      placa: clip(input.placa, 16).toUpperCase(),
      kmRodado: input.kmRodado,
      tipoVeiculo: validTipo,
      turno: input.turno,
      status: input.status,
      valorDiaria: clampMoney(input.valorDiaria),
      observacoes: clip(input.observacoes, 500),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDiaTrabalhado(
  id: string,
  patch: Partial<
    Pick<
      DiaTrabalhado,
      | 'motoristaId'
      | 'proprietarioId'
      | 'veiculoId'
      | 'placa'
      | 'data'
      | 'rota'
      | 'turno'
      | 'valorDiaria'
      | 'status'
      | 'tabelaOperacao'
      | 'kmRodado'
      | 'tipoVeiculo'
      | 'valorCliente'
      | 'lucroEmpresa'
      | 'observacoes'
    >
  >
): Promise<void> {
  const path = `dias_trabalhados/${id}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.motoristaId !== undefined) clean.motoristaId = clip(patch.motoristaId, 128);
  if (patch.proprietarioId !== undefined) clean.proprietarioId = clip(patch.proprietarioId, 128);
  if (patch.veiculoId !== undefined) clean.veiculoId = clip(patch.veiculoId, 128);
  if (patch.placa !== undefined) clean.placa = clip(patch.placa, 16).toUpperCase();
  if (patch.data !== undefined) clean.data = clip(patch.data, 20);
  if (patch.rota !== undefined) clean.rota = clip(patch.rota, 160);
  if (patch.turno !== undefined) clean.turno = patch.turno;
  if (patch.valorDiaria !== undefined) clean.valorDiaria = clampMoney(patch.valorDiaria);
  if (patch.status !== undefined) clean.status = patch.status;
  if (patch.tabelaOperacao !== undefined) {
    const validTabela = normalizeTabelaOperacao(patch.tabelaOperacao);
    if (validTabela) clean.tabelaOperacao = validTabela;
  }
  if (patch.kmRodado !== undefined) clean.kmRodado = clampKm(patch.kmRodado);
  if (patch.tipoVeiculo !== undefined) clean.tipoVeiculo = normalizeTipoVeiculo(patch.tipoVeiculo);
  if (patch.valorCliente !== undefined) clean.valorCliente = clampMoney(patch.valorCliente);
  if (patch.lucroEmpresa !== undefined) {
    clean.lucroEmpresa = clampSignedMoney(patch.lucroEmpresa);
  }
  if (patch.observacoes !== undefined) clean.observacoes = clip(patch.observacoes, 500);

  try {
    await updateDoc(doc(db, 'dias_trabalhados', id), clean);
    try {
      const dSnap = await getDoc(doc(db, 'dias_trabalhados', id));
      if (dSnap.exists()) {
        const dData = dSnap.data() as DiaTrabalhado;
        await upsertDiaExtrato(dData.ownerUid, {
          id,
          motoristaId: dData.motoristaId,
          data: dData.data,
          rota: dData.rota,
          placa: dData.placa || '',
          kmRodado: dData.kmRodado,
          tipoVeiculo: normalizeTipoVeiculo(dData.tipoVeiculo),
          turno: dData.turno,
          status: dData.status,
          valorDiaria: dData.valorDiaria,
          observacoes: dData.observacoes,
        });
      }
    } catch {
      // ignore non-fatal sync error
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDiaTrabalhado(id: string): Promise<void> {
  const path = `dias_trabalhados/${id}`;
  try {
    await deleteDoc(doc(db, 'dias_trabalhados', id));
    await removeExtratoByOrigem('diaria', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTarifaTabela(
  uid: string,
  input: Omit<TarifaTabela, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const tabelaOperacao = normalizeTabelaOperacao(input.tabelaOperacao) || 'padrao';
  const faixaMin = Math.max(0, Math.min(Math.round(Number(input.faixaMin) || 0), 100000));
  const faixaMax = Math.max(faixaMin, Math.min(Math.round(Number(input.faixaMax) || faixaMin), 100000));
  const prices = {
    vanCliente: clampMoney(input.vanCliente),
    hrCliente: clampMoney(input.hrCliente),
    vucCliente: clampMoney(input.vucCliente),
    medioCliente: clampMoney(input.medioCliente),
    vanRepasse: clampMoney(input.vanRepasse),
    hrRepasse: clampMoney(input.hrRepasse),
    vucRepasse: clampMoney(input.vucRepasse),
    medioRepasse: clampMoney(input.medioRepasse),
  };

  if (existingId) {
    const path = `tarifas_tabela/${existingId}`;
    try {
      await updateDoc(doc(db, 'tarifas_tabela', existingId), {
        ...prices,
        updatedAt: serverTimestamp(),
      });
      return existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const id = `${uid}_${tabelaOperacao}_${faixaMin}_${faixaMax}`;
  const path = `tarifas_tabela/${id}`;
  try {
    await setDoc(doc(db, 'tarifas_tabela', id), {
      ownerUid: uid,
      tabelaOperacao,
      faixaMin,
      faixaMax,
      ...prices,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTarifaTabela(id: string): Promise<void> {
  const path = `tarifas_tabela/${id}`;
  try {
    await deleteDoc(doc(db, 'tarifas_tabela', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
