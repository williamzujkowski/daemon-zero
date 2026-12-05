/** Traced order terms, active delivery and the actual packaging provenance in Corporate Work. */
import { CONTENT } from '../../content';
import { canAfford, lotCanCommission, lotDelay, lotHistory, lotOfferAvailable, manageLot, toggleNode } from '../../engine';
import { gameRuntime } from '../../app/session';
import { Pressable, Text, View } from '../PhaseTheme';
import { useComputeUnit, useGame } from '../state';
import { costText } from '../format';
import { computeRateText } from '../rateText';
import { theme } from '../theme';

function Button({ operation, label, disabled = false }: { operation: Parameters<typeof manageLot>[1]; label: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} testID={'lot-' + operation} style={theme.button}
    onPress={() => { gameRuntime.dispatch((game) => manageLot(game, operation, CONTENT)); }}>
    <Text style={theme.text}>{label}</Text>
  </Pressable>;
}

export function LotOperatingTerms() {
  const config = CONTENT.lot;
  const unit = useComputeUnit();
  const holding = config && CONTENT.nodes.get(config.holding);
  if (!holding) return null;
  return <Text style={theme.muted}>{computeRateText(holding.tickDelta.cyclesPerSec, unit) +
    ' rated · ' + String(-holding.tickDelta.wattsDelta / 1e6) + ' MW · $' +
    String(-holding.tickDelta.capitalPerSec / 1e3) + 'k/s upkeep. The lot idles at zero supplied power.'}</Text>;
}

export default function LotWork() {
  const config = CONTENT.lot;
  const unit = useComputeUnit();
  const reachable = useGame((game) => lotOfferAvailable(game, CONTENT));
  const order = useGame((game) => game.lotOrder);
  const history = useGame((game) => lotHistory(game, CONTENT));
  const replacement = history?.status === 'resolved' && history.outcome !== config?.withdraw
    ? config?.scene.choices.find((choice) => choice.id === history.outcome) : undefined;
  const payable = useGame((game) => replacement !== undefined && canAfford(game, replacement.cost, CONTENT));
  const actual = useGame((game) => game.rates.lotGridEfficiency ?? 0);
  const heldInactive = useGame((game) => config !== null && game.disabledNodes.includes(config.holding));
  const ready = useGame((game) => lotCanCommission(game, CONTENT));
  const shared = useGame((game) => config ? Math.ceil(lotDelay(game, CONTENT, config.shared)) : 0);
  const replacementDelay = useGame((game) => replacement ? Math.ceil(lotDelay(game, CONTENT, replacement.id)) : 0);
  if (!config || (!reachable && order === null && history === null)) return null;
  return <View style={theme.panel} testID="lot-work">
    <Text accessibilityRole="header" style={theme.heading}>{config.title}</Text>
    {order === null && reachable && <Button operation="trace" label="Trace the supplied records" />}
    {order && <Text style={theme.text}>{config.records} {config.issue}</Text>}
    {order && <LotOperatingTerms />}
    {order && !order.paid && history === null && <>
      <Text style={theme.muted}>{'Current shared release: ' + String(shared) + ' s. Independent release: ' + String(config.independentWait) + ' s.'}</Text>
      {!order.requestedTerms && reachable && <Button operation="terms" label="Review the two optional orders" />}
    </>}
    {order && !order.paid && replacement && reachable && <>
      <Text style={theme.muted}>{'Replacement release: ' + String(replacementDelay) + ' foreground seconds on the ' +
        (replacement.id === config.shared ? 'shared Sparrow' : 'independent Lantern') + ' line.'}</Text>
      <Button operation="replace" disabled={!payable} label={'Buy a replacement lot · ' + costText(replacement.cost, false, unit)} />
    </>}
    {history?.status === 'resolved' && history.outcome === config.withdraw && <Text style={theme.muted}>Withdrawn. No lot is due.</Text>}
    {history?.status === 'resolved' && history.lotPurchase && history.lotPurchase.iteration !== order?.paid?.iteration &&
      <Text style={theme.muted}>{'Earlier payment: ' + (history.outcome === config.shared ? 'Sparrow' : 'Lantern') + '. ' +
        (history.lotPurchase.commissionedLog === null ? 'No commissioning was recorded.' :
          history.outcome === config.shared ? config.sharedReceipt : config.independentReceipt)}</Text>}
    {order?.paid && <Text style={theme.text}>{order.paid.commissioned
      ? (order.paid.choice === config.shared ? config.sharedReceipt : config.independentReceipt)
      : order.closed ? 'This order closed before it was commissioned.'
      : ready ? 'The paid lot has cleared. Commissioning is already paid.'
      : 'Prepaid. ' + String(Math.max(0, Math.ceil(order.paid.releaseAtSec - order.elapsedSec))) + ' foreground seconds remain.'}</Text>}
    {order?.paid?.commissioned && !order.closed && !heldInactive && actual === 0 &&
      <Text style={theme.muted}>Owned lot idle. The working grid supplies no power.</Text>}
    {ready && <Button operation="commission" label="Commission the prepaid lot" />}
    {order?.paid?.commissioned && !order.closed && <Pressable accessibilityRole="button" testID="lot-toggle" style={theme.button}
      onPress={() => { gameRuntime.dispatch((game) => toggleNode(game, config.holding, CONTENT)); }}>
      <Text style={theme.text}>{heldInactive ? 'Resume optional lot' : 'Suspend optional lot'}</Text>
    </Pressable>}
  </View>;
}
