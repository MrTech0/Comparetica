// Estas comprobaciones se compilan sin crear vistas ni necesitar un navegador.
import type { addComparativa, getComparativas, getRenovaciones, addRenovacion } from '../../src/js/db.ts';
import type { APP_EVENTS, emitAppEvent, onAppEvent } from '../../src/js/events.ts';
import type { M3DateRangePicker } from '../../src/js/components/date_range_picker.ts';
import type { prefillCalculatorForRenewal, relaunchComparisonForScoring } from '../../src/js/views/calculator_view.ts';
import type { createBillForm } from '../../src/js/views/calculator/form.ts';
import type { compareLight, compareGas } from '../../src/js/views/calculator/offers.ts';
import type { openNewRenewalDialogFromHistory } from '../../src/js/views/renewals.ts';
import type { HistoryActions } from '../../src/js/views/history/actions.ts';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Check<T extends true> = T;
type Comparison = Awaited<ReturnType<typeof getComparativas>>[number];
type Renewal = Awaited<ReturnType<typeof getRenovaciones>>[number];
type Form = ReturnType<typeof createBillForm>;
type AppEvent = (typeof APP_EVENTS)[keyof typeof APP_EVENTS];
type OnRange = NonNullable<ConstructorParameters<typeof M3DateRangePicker>[1]>;
export type ViewContracts = [
  Check<Equal<Parameters<typeof emitAppEvent>[0], AppEvent>>,
  Check<Equal<Parameters<typeof onAppEvent>[0], AppEvent>>,
  Check<Equal<Parameters<OnRange>, [Date | null, Date | null]>>,
  Check<Equal<Parameters<typeof addComparativa>[2], 'LUZ' | 'GAS' | 'DUAL'>>,
  Check<Equal<Comparison['tipo_energia'], 'LUZ' | 'GAS' | 'DUAL' | null>>,
  Check<Equal<Parameters<HistoryActions['changeContract']>[1], Comparison['estado_contrato']>>,
  Check<Equal<Parameters<HistoryActions['changeStatus']>[1], Exclude<Comparison['estado'], 'Por revisar'>>>,
  Check<Equal<Parameters<typeof relaunchComparisonForScoring>[0], Comparison>>,
  Check<Equal<Parameters<typeof openNewRenewalDialogFromHistory>[0], Comparison>>,
  Check<Equal<Parameters<typeof addRenovacion>[0]['tipo_energia'], 'Luz' | 'Gas'>>,
  Check<Equal<Renewal['cups'], string | null>>,
  Check<Renewal extends Parameters<typeof prefillCalculatorForRenewal>[0] ? true : false>,
  Check<ReturnType<Form['readLight']> extends Parameters<typeof compareLight>[0] ? true : false>,
  Check<ReturnType<Form['readGas']> extends Parameters<typeof compareGas>[0] ? true : false>,
  Check<Equal<Extract<keyof ReturnType<Form['readGas']>, 'p1Pot' | 'p1PotPrice'>, never>>,
  Check<Equal<Extract<keyof ReturnType<Form['readLight']>, 'consumo' | 'fixedPrice'>, never>>,
];
