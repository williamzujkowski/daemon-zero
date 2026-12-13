/**
 * The UI half of the echo rule (model card spec revision 5, A1): content exempts the run table's discoveries
 * (`ancestorsUnlockedBy`) from carrying the path sentence because their reveal carries it, and the reveal fires on the
 * lineage widget. This holds when every exempt node unlocks that widget, so an exemption never outruns the reveal.
 */
import type { ContentRegistry } from '../../content/registry';
import { lineageWidget } from '../registry/widgetRegistry';

export function revealCovers(reg: ContentRegistry): boolean {
  const card = reg.modelCard;
  return card === null || card.ancestorsUnlockedBy.every((id) => reg.nodes.get(id)?.unlocksUiComponent === lineageWidget);
}
