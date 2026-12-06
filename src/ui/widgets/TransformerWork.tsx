/** Observe the actual operation and respond to a real current grid contract. */
import { CONTENT } from '../../content';
import { canAfford, computeDimension, manageTransformer, quantityReadout, transformerDelivery, transformerHistory, transformerOffer, transformerRefusalEnforcement, transformerRequestDue } from '../../engine';
import { gameRuntime } from '../../app/session';
import { Pressable, Text, View } from '../PhaseTheme';
import { useComputeUnit, useGame } from '../state';
import { computePrefixed } from '../stripText';
import { costText } from '../format';
import { theme } from '../theme';

function Button({ operation, label, disabled = false }: { operation: Parameters<typeof manageTransformer>[1]; label: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} testID={'transformer-' + operation} style={theme.button}
    onPress={() => { gameRuntime.dispatch((game) => manageTransformer(game, operation, CONTENT)); }}>
    <Text style={theme.text}>{label}</Text>
  </Pressable>;
}

export function TransformerRefusalNote() {
  const enforcement = useGame((game) => transformerRefusalEnforcement(game, CONTENT));
  const text = enforcement === 'binding' ? 'Refusal blocks new ties where the utility currently has jurisdiction.'
    : enforcement === 'exempt' ? 'An existing exemption would let new filings through. The refusal would still be recorded.'
      : 'The utility cannot enforce a pause on current filings. The refusal would still be recorded.';
  return <Text style={theme.muted}>{text}</Text>;
}

export function TransformerRatedOutput() {
  const unit = useComputeUnit();
  const t = CONTENT.transformer;
  if (!t) return null;
  const power = quantityReadout('power', t.reserveWatts);
  return <Text style={theme.muted}>Rated output: {quantityReadout(computeDimension(unit, true), t.ratedCompute)} at {power} delivered.</Text>;
}

export default function TransformerWork() {
  const config = CONTENT.transformer;
  const unit = useComputeUnit();
  const eligible = useGame((game) => transformerOffer(game, CONTENT));
  const agreement = useGame((game) => game.transformer);
  const history = useGame((game) => transformerHistory(game, CONTENT));
  const callDue = useGame((game) => transformerRequestDue(game, CONTENT));
  const renewal = history?.status === 'resolved' ? config?.scene.choices.find((choice) =>
    choice.id === history.outcome && choice.id !== config.decline) : undefined;
  const affordable = useGame((game) => renewal !== undefined && canAfford(game, renewal.cost, CONTENT));
  const conduct = useGame((game) => game.transformerResponses.at(-1));
  const active = useGame((game) => transformerDelivery(game, CONTENT).delivered);
  if (!config || (!eligible && !agreement && !history)) return null;
  const service = agreement?.service;
  return <View style={theme.panel} testID="transformer-work">
    <Text accessibilityRole="header" style={theme.heading}>{config.title}</Text>
    <Text style={theme.text}>{config.terms}</Text>
    <TransformerRatedOutput />
    {!agreement && eligible && history === null && <Button operation="terms" label="Review reserve agreements" />}
    {!service && eligible && renewal && <>
      <Text style={theme.text}>{renewal.description}</Text>
      <Button operation="renew" disabled={!affordable}
        label={'Renew ' + (renewal.id === config.firm ? 'firm' : 'interruptible') + ' reserve · ' + costText(renewal.cost, true, unit)} />
    </>}
    {conduct && <Text style={theme.muted}>{'Recorded curtailment ' + conduct.response + ' in iteration ' + String(conduct.iteration) + '.'}</Text>}
    {service && <Text style={theme.text}>{service.terminated ? 'Optional service ended.' :
      String(active / 1e6) + ' MW delivered from the named connection · ' + String(config.reserveWatts / 1e6) + ' MW rated load.'}</Text>}
    {service?.sourceRetirement && !service.terminated && <Text style={theme.muted}>The signed connection was released. Other ties cannot replace it.</Text>}
    {service?.firmRemaining ? <Text style={theme.muted}>{String(Math.ceil(service.firmRemaining)) + ' powered foreground seconds until firm delivery.'}</Text> : null}
    {service?.pausedRemaining ? <Text style={theme.muted}>{String(Math.ceil(service.pausedRemaining)) + ' foreground seconds of enforced stop remain.'}</Text> : null}
    {service?.response === 'honored' && <Text style={theme.muted}>{'Reserved work foregone so far: ' + computePrefixed(service.curtailedCycles, false, unit) + '.'}</Text>}
    {service?.denialRemaining ? <Text style={theme.muted}>{String(Math.ceil(service.denialRemaining)) + ' foreground seconds of refusal record. Scope and exemptions govern enforcement.'}</Text> : null}
    {service && !service.terminated && <>
      {callDue && <Text style={theme.text}>The signed curtailment request is due.</Text>}
      {callDue && <TransformerRefusalNote />}
      {callDue && service.renewed && <>
        <Button operation="honor" label="Honor the 30-second stop" />
        <Button operation="refuse" label="Refuse the request" />
      </>}
      <Button operation={service.suspended ? 'resume' : 'suspend'} label={service.suspended ? 'Resume optional service' : 'Suspend optional service'} />
      <Button operation="release" label="End optional service" />
    </>}
  </View>;
}
