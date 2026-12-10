import { useApp } from '../lib/app';
import { textoPrazo, useCiclos } from '../lib/ciclos';
import { dataBR } from '../lib/format';
import { Icon } from './icons';

/** Aviso no painel quando há medição do período aberta (unidade: só enquanto não enviou). */
export function AvisoMedicao() {
  const { papelAtivo } = useApp();
  const { abertos, hoje } = useCiclos();
  const soUnidade = papelAtivo === 'usuario';
  const c = abertos.find((x) => !soUnidade || !x.enviados);
  if (!c) return null;
  return (
    <div class="alert info row between wrap" role="status">
      <span><Icon n="calendario" style={{ width: 15, height: 15, verticalAlign: '-2px', marginRight: 6 }} />
        <b>Medição de {dataBR(c.data_referencia)}</b>: {textoPrazo(c, hoje, c.reaberto_ate)}
        {soUnidade ? '. Registre a pontuação atual, a expectativa e o feedback dos seus critérios.' : ` · ${c.enviados} de ${c.unidades} unidade(s) enviaram.`}</span>
      <a class="btn primary sm" href={'/medicao/' + c.id}>{soUnidade ? 'Registrar medição' : 'Acompanhar'}</a>
    </div>
  );
}
