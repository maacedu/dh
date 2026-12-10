import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRoutePricing, mergeTariffRows } from '../src/lib/pricingTables';
import {
  buildDriverWhatsappUrl,
  computeMotoristaPendingFields,
  evaluateDateStatus,
  findMotoristaDuplicates,
  findProprietarioDuplicates,
  findVeiculoDuplicates,
  formatCepMask,
  formatCpfMask,
  formatPhoneMask,
  formatPlateMask,
  getTodayIso,
  isValidBrazilianCpf,
  normalizeDigitsOnly,
  normalizePlateOnly,
  suggestSituacaoMotorista,
  suggestSituacaoVeiculo,
} from '../src/lib/compliance';
import {
  createSessionToken,
  handleLoginRequest,
  resetLoginRateLimitForTests,
  verifyAccessPassword,
  verifySessionToken,
} from '../server/core';
import type { Motorista, Proprietario, TarifaTabela, Veiculo } from '../src/types/fleet';

function makeMotorista(overrides: Partial<Motorista> = {}): Motorista {
  return {
    id: 'mot-1',
    ownerUid: 'owner-1',
    nomeCompleto: 'João da Silva',
    cpf: '123.456.789-01',
    cnh: '12345678900',
    categoriaCnh: '',
    validadeCnh: '',
    telefone: '(11) 99999-1111',
    placa: 'ABC-1D23',
    tipoVeiculo: 'Van',
    proprietarioId: '',
    situacaoCadastral: 'aprovado',
    camposPendentes: [],
    ...overrides,
  };
}

function makeVeiculo(overrides: Partial<Veiculo> = {}): Veiculo {
  return {
    id: 'vei-1',
    ownerUid: 'owner-1',
    placa: 'ABC-1D23',
    modelo: 'Sprinter',
    marca: 'Mercedes-Benz',
    ano: '2022',
    renavam: '00123456789',
    tipoVeiculo: 'Van',
    proprietarioId: 'prop-1',
    motoristaId: 'mot-1',
    validadeCrlv: '2099-12-31',
    situacaoCadastral: 'aprovado',
    camposPendentes: [],
    ...overrides,
  };
}

function makeProprietario(overrides: Partial<Proprietario> = {}): Proprietario {
  return {
    id: 'prop-1',
    ownerUid: 'owner-1',
    nomeCompleto: 'Transportadora Modelo Ltda',
    cpfCnpj: '12.345.678/0001-99',
    contato: '(11) 98888-2222',
    situacaoCadastral: 'aprovado',
    ...overrides,
  };
}

describe('Tabelas de Frete e Repasse (pricingTables)', () => {
  it('calcula corretamente valores padrão para Van, HR, VUC e Médio', () => {
    const van = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 20,
      tipoVeiculo: 'Van',
    });
    assert.equal(van.matched, true);
    assert.equal(van.faixaLabel, '1 a 25 km');
    assert.equal(van.valorCliente, 280);
    assert.equal(van.valorRepasse, 250);
    assert.equal(van.lucroEmpresa, 30);
    assert.equal(van.margemPercent, 10.7);
    assert.equal(van.aboveMaxKm, false);

    const hr = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 120,
      tipoVeiculo: 'HR',
    });
    assert.equal(hr.valorCliente, 377);
    assert.equal(hr.valorRepasse, 342);
    assert.equal(hr.lucroEmpresa, 35);

    const vuc = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 180,
      tipoVeiculo: 'VUC',
    });
    assert.equal(vuc.valorCliente, 449);
    assert.equal(vuc.valorRepasse, 489);
    assert.equal(vuc.lucroEmpresa, -40);

    const medio = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 230,
      tipoVeiculo: 'Médio',
    });
    assert.equal(medio.valorCliente, 833);
    assert.equal(medio.valorRepasse, 843);
    assert.equal(medio.lucroEmpresa, -10);
  });

  it('calcula corretamente First Mile - Guarulhos II (SP) na faixa 0 a 50 km', () => {
    const fm = calculateRoutePricing({
      tabelaOperacao: 'first_mile_gru',
      kmRodado: 18,
      tipoVeiculo: 'Van',
    });
    assert.equal(fm.matched, true);
    assert.equal(fm.valorCliente, 298);
    assert.equal(fm.valorRepasse, 250);
    assert.equal(fm.lucroEmpresa, 48);
  });

  it('sinaliza aboveMaxKm acima de 250 km e rejeita entradas inválidas', () => {
    const above = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 310,
      tipoVeiculo: 'Van',
    });
    assert.equal(above.matched, true);
    assert.equal(above.aboveMaxKm, true);
    assert.equal(above.faixaLabel, '201 a 250 km');

    const zeroKm = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 0,
      tipoVeiculo: 'Van',
    });
    assert.equal(zeroKm.matched, false);

    const noVehicle = calculateRoutePricing({
      tabelaOperacao: 'padrao',
      kmRodado: 50,
      tipoVeiculo: '',
    });
    assert.equal(noVehicle.matched, false);
  });

  it('mescla tarifas personalizadas preservando fallback quando vanRepasse é zero', () => {
    const custom: TarifaTabela[] = [
      {
        id: 'custom-1',
        ownerUid: 'owner-1',
        tabelaOperacao: 'padrao',
        faixaMin: 1,
        faixaMax: 25,
        vanCliente: 310,
        hrCliente: 320,
        vucCliente: 360,
        medioCliente: 500,
        vanRepasse: 0,
        hrRepasse: 265,
        vucRepasse: 380,
        medioRepasse: 520,
      },
    ];
    const rows = mergeTariffRows('padrao', custom);
    const first = rows.find((r) => r.faixaMin === 1 && r.faixaMax === 25);
    assert.ok(first);
    assert.equal(first.vanCliente, 310);
    assert.equal(first.vanRepasse, 250);
    assert.equal(first.hrRepasse, 265);
  });
});

describe('Compliance, Pendências e Detecção de Duplicidade (compliance)', () => {
  it('verifica campos pendentes de motorista sem exigir categoria ou validade da CNH', () => {
    const complete = makeMotorista({ categoriaCnh: '', validadeCnh: '' });
    assert.deepEqual(computeMotoristaPendingFields(complete), []);

    const missing = computeMotoristaPendingFields({
      nomeCompleto: 'Carlos',
      cpf: '',
      cnh: ' ',
      telefone: '(11) 99999-0000',
    });
    assert.deepEqual(missing, ['CPF', 'CNH']);
  });

  it('normaliza dígitos e placas corretamente', () => {
    assert.equal(normalizeDigitsOnly('123.456.789-01'), '12345678901');
    assert.equal(normalizePlateOnly('abc-1d23'), 'ABC1D23');
  });

  it('detecta duplicidades de motorista, veículo e proprietário respeitando excludeId', () => {
    const motoristas = [
      makeMotorista({
        id: 'mot-1',
        nomeCompleto: 'João da Silva',
        cpf: '123.456.789-01',
        cnh: '11122233344',
        telefone: '(11) 99999-1111',
        placa: 'ABC-1D23',
      }),
    ];

    const motDup = findMotoristaDuplicates(
      {
        cpf: '12345678901',
        cnh: '11122233344',
        telefone: '11999991111',
        placa: 'abc1d23',
      },
      motoristas
    );
    assert.deepEqual(
      motDup.map((d) => d.field),
      ['CPF', 'CNH', 'Telefone', 'Placa']
    );

    const motSelf = findMotoristaDuplicates(
      { cpf: '12345678901', placa: 'ABC1D23' },
      motoristas,
      'mot-1'
    );
    assert.equal(motSelf.length, 0);

    const veiculos = [makeVeiculo({ id: 'vei-1', placa: 'XYZ-9A88', renavam: '99887766554' })];
    const veiDup = findVeiculoDuplicates(
      { placa: 'xyz9a88', renavam: '99887766554' },
      veiculos
    );
    assert.deepEqual(
      veiDup.map((d) => d.field),
      ['Placa', 'RENAVAM']
    );

    const props = [makeProprietario({ id: 'prop-1', cpfCnpj: '12.345.678/0001-99' })];
    const propDup = findProprietarioDuplicates({ cpfCnpj: '12345678000199' }, props);
    assert.equal(propDup.length, 1);
    assert.equal(propDup[0].field, 'CPF/CNPJ');
  });

  it('avalia datas de validade e sugere situação cadastral corretamente', () => {
    assert.equal(evaluateDateStatus(''), 'pendente');
    assert.equal(evaluateDateStatus('2000-01-01'), 'vencido');
    assert.equal(evaluateDateStatus(getTodayIso()), 'a_vencer');
    assert.equal(evaluateDateStatus('2099-12-31'), 'valido');

    assert.equal(
      suggestSituacaoMotorista(makeMotorista({ validadeCnh: '2000-01-01', situacaoCadastral: 'aprovado' })),
      'documentacao_vencida'
    );
    assert.equal(
      suggestSituacaoVeiculo(makeVeiculo({ validadeCrlv: '2000-01-01', situacaoCadastral: 'aprovado' })),
      'documentacao_vencida'
    );
  });

  it('valida CPF brasileiro pelo dígito verificador e aplica máscaras corretamente', () => {
    assert.equal(isValidBrazilianCpf('52998224725'), true);
    assert.equal(isValidBrazilianCpf('529.982.247-25'), true);
    assert.equal(isValidBrazilianCpf('11111111111'), false);
    assert.equal(isValidBrazilianCpf('52998224724'), false);
    assert.equal(isValidBrazilianCpf('12345'), false);

    assert.equal(formatCpfMask('52998224725'), '529.982.247-25');
    assert.equal(formatPhoneMask('11987654321'), '(11) 98765-4321');
    assert.equal(formatPhoneMask('5511987654321'), '(11) 98765-4321');
    assert.equal(formatPhoneMask('1133334444'), '(11) 3333-4444');
    assert.equal(formatCepMask('01310100'), '01310-100');
    assert.equal(formatPlateMask('abc-1d23'), 'ABC1D23');

    assert.equal(
      buildDriverWhatsappUrl('(11) 98765-4321'),
      'https://wa.me/5511987654321'
    );
    assert.equal(
      buildDriverWhatsappUrl('11987654321', 'Olá motorista'),
      'https://wa.me/5511987654321?text=Ol%C3%A1%20motorista'
    );
    assert.equal(buildDriverWhatsappUrl('123'), '');
  });
});

describe('Autenticação e Rate Limiting do Servidor (server/core)', () => {
  beforeEach(() => {
    resetLoginRateLimitForTests();
  });

  it('valida senha administrativa configurada e tokens de sessão assinados', () => {
    const expectedPassword = process.env.APP_ACCESS_PASSWORD || '4907';
    assert.equal(verifyAccessPassword(expectedPassword), true);
    assert.equal(verifyAccessPassword('senha-errada'), false);

    const token = createSessionToken();
    assert.equal(verifySessionToken(token), true);
    assert.equal(verifySessionToken(`${token}x`), false);
    assert.equal(verifySessionToken('invalido'), false);
  });

  it('bloqueia temporariamente após 8 tentativas inválidas e libera com login válido em outro IP', () => {
    for (let i = 0; i < 8; i++) {
      const res = handleLoginRequest('0000', '192.168.0.10');
      assert.equal(res.status, 401);
    }

    const blocked = handleLoginRequest('0000', '192.168.0.10');
    assert.equal(blocked.status, 429);
    assert.ok(blocked.retryAfterSeconds && blocked.retryAfterSeconds > 0);

    const expectedPassword = process.env.APP_ACCESS_PASSWORD || '4907';
    const otherIp = handleLoginRequest(expectedPassword, '192.168.0.20');
    assert.equal(otherIp.status, 200);
    assert.equal(otherIp.body.ok, true);
    assert.equal(typeof otherIp.body.sessionToken, 'string');
  });
});
