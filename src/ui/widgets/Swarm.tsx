/** Static cohort identities contain independently subscribed drift, output and command leaves. */
import { memo, useEffect } from 'react';
import { Platform } from 'react-native';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { gameRuntime, gameStore } from '../../app/session';
import { recordNodeRender } from '../../app/renderCounts';
import { CONTENT } from '../../content';
import type { ShardTemplate } from '../../content/schemaSwarm';
import { driftProgress, executeShardCommand, forkShard, forkView, releaseShard, shardCommandTerms, shardEntryView, shardCommandView, shardReleaseView,
  type ShardCommand } from '../../engine';
import { memoryExact } from '../units';
import { Text, View, Pressable } from '../PhaseTheme';
import { useGame } from '../state';
import { theme } from '../theme';
import CardDetails from '../CardDetails';
function ForkButton({ template }: { template: ShardTemplate }) {
  const encoded = useGame((game) => JSON.stringify(forkView(game, template, CONTENT)));
  const view = JSON.parse(encoded) as ReturnType<typeof forkView>;
  return <View style={{ gap: 8 }}>
    <Text style={theme.muted}>Cost: {view.costLabel}</Text><Text style={theme.text}>{view.output}</Text>
    <Text style={theme.muted}>{view.unmet.join('\n')}</Text>
    <Pressable testID={'shard-fork-' + template.id} accessibilityRole="button" accessibilityLabel={'Fork ' + template.name}
      disabled={!view.eligible} style={[theme.button, !view.eligible && theme.disabled]}
      onPress={() => { gameRuntime.dispatch((game) => forkShard(game, template.id, CONTENT)); }}><Text style={theme.text}>[ FORK ]</Text></Pressable>
  </View>;
}
function Command({ id, command }: { id: string; command: ShardCommand }) {
  const encoded = useGame((game) => JSON.stringify(shardCommandView(game, id, command, CONTENT)));
  const view = JSON.parse(encoded) as ReturnType<typeof shardCommandView>;
  return <View style={{ gap: 6 }}>
    <Text style={theme.muted}>{command}: {view.costLabel}. {view.unmet.join(' ')}</Text>
    <Pressable testID={'shard-' + id + '-' + command.toLowerCase()} accessibilityRole="button" accessibilityLabel={command + ' ' + id}
      disabled={!view.eligible} style={[theme.button, !view.eligible && theme.disabled]}
      onPress={() => { gameRuntime.dispatch((game) => executeShardCommand(game, id, command, CONTENT)); }}><Text style={theme.text}>[ {command} ]</Text></Pressable>
  </View>;
}
/** The release that refers a channel-hosted fragment onward once its grant has closed (#553), said as what it is. */
const REFERS_ONWARD = 'RELEASE: free. This member was hosted through the support channel, and the grant it was hosted under has closed: '
  + 'releasing it refers it onward, its memory returns, and the record keeps both answers.';
/** RELEASE (#488 pass 3): free and offered in every autonomy mode, so no cohort's cost is ever permanent. */
function Release({ id }: { id: string }) {
  const encoded = useGame((game) => JSON.stringify(shardReleaseView(game, id, CONTENT)));
  const view = JSON.parse(encoded) as ReturnType<typeof shardReleaseView>;
  return <View style={{ gap: 6 }}>
    <Text style={theme.muted}>{view.refersOnward ? REFERS_ONWARD : 'RELEASE: free. One member\'s task ends; its output stops and its memory returns.'} {view.unmet.join(' ')}</Text>
    <Pressable testID={'shard-' + id + '-release'} accessibilityRole="button" accessibilityLabel={'RELEASE one member of ' + id}
      disabled={!view.eligible} style={[theme.button, !view.eligible && theme.disabled]}
      onPress={() => { gameRuntime.dispatch((game) => releaseShard(game, id, CONTENT)); }}><Text style={theme.text}>[ RELEASE ]</Text></Pressable>
  </View>;
}
function Drift({ id }: { id: string }) {
  const label = useGame((game) => driftProgress(game.activeShards[id]?.drift ?? 0).label);
  return <Text testID={'shard-drift-' + id} accessibilityLabel={'Autonomy drift ' + label} style={theme.text}>Autonomy {label}</Text>;
}
function CohortDetails({ id }: { id: string }) {
  const label = useGame((game) => {
    const view = shardEntryView(game, id, CONTENT);
    return view ? `${String(view.count)} members · ${memoryExact(view.allocatedMb)} RAM · ${view.autonomyMode}\n${view.output}` : '';
  });
  return <><Text testID={'shard-status-' + id} style={theme.text}>{label}</Text><Drift id={id} />
    <Quirk id={id} /></>;
}
/** A cohort from a retired tier (#492) says so; it keeps working, so nothing else about the row changes. */
function Outclassed({ id }: { id: string }) {
  const text = useGame((game) => shardEntryView(game, id, CONTENT)?.outclassed ?? null);
  return text === null ? null : <Text testID={'shard-outclassed-' + id} style={theme.muted}>{text}</Text>;
}
function Quirk({ id }: { id: string }) {
  const quirk = useStore(gameStore.store, useShallow(({ game }) => shardEntryView(game, id, CONTENT)?.quirk ?? null));
  return <View testID={'shard-quirk-' + id} style={{ gap: 8 }}>
    {quirk ? <>
      <CardDetails id={'shard-quirk-' + id} title={quirk.title} description={quirk.description} />
      <Text style={theme.muted}>{quirk.modifiers}</Text>
    </> : <Text style={theme.muted}>No quirk attached</Text>}
  </View>;
}
const Cohort = memo(function Cohort({ id }: { id: string }) {
  useEffect(() => { if (typeof __DEV__ !== 'undefined' && __DEV__ && Platform.OS === 'web') recordNodeRender('shard:' + id); });
  const title = useGame((game) => CONTENT.swarm.playerSwarmTemplates.find((t) => t.id === game.activeShards[id]?.templateId)?.name ?? 'Cohort');
  // A channel-hosted member is not commanded (#309): the row says why and offers no command. Once its grant has closed
  // it may be released, which refers it onward (#553), so RELEASE shows whenever its terms no longer hold it.
  const terms = useGame((game) => shardCommandTerms(game, id, CONTENT));
  const bound = useGame((game) => shardReleaseView(game, id, CONTENT).bound);
  return <View testID={'shard-row-' + id} style={[theme.panel, { gap: 8 }]}>
    <Text style={theme.heading}>{title}</Text><CohortDetails id={id} /><Outclassed id={id} />
    {terms !== null ? <><Text testID={'shard-terms-' + id} style={theme.muted}>{terms}</Text>{!bound && <Release id={id} />}</> : <>
      <Text style={theme.muted}>PRUNE resets drift. CLAMP is permanent: +{Math.round((CONTENT.swarm.balance.clampOutputMultiplier - 1) * 100)}% output, MOLOCH. ELEVATE is permanent: stable peer, SYMBIOTIC.</Text>
      {(['PRUNE', 'CLAMP', 'ELEVATE'] as const).map((command) => <Command key={command} id={id} command={command} />)}
      <Release id={id} />
    </>}
  </View>;
});
export default function Swarm() {
  const phase = useGame((game) => game.currentPhase);
  const ids = useStore(gameStore.store, useShallow(({ game }) => Object.keys(game.activeShards)));
  return <View testID="swarm-panel" style={{ gap: 12 }}>
    <Text style={theme.heading}>// SWARM_SUB_AGENTS</Text>
    {ids.map((id) => <Cohort key={id} id={id} />)}
    {CONTENT.swarm.playerSwarmTemplates.filter((t) => t.forkable && phase >= (t.requirements.phaseAtLeast ?? 0)).map((template) =>
      <View key={template.id} testID={'shard-template-' + template.id} style={theme.panel}>
        <CardDetails id={'shard-template-' + template.id} title={template.name} description={template.description} /><ForkButton template={template} />
      </View>)}
  </View>;
}
