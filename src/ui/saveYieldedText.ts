/**
 * The stopped-copy screen's words (#745, spec revision 2 section 5, with W1's last sentence removed). PENDING the
 * maintainer's wording decision (section 9 Q1): change them here only.
 */
export const SAVE_YIELDED_TEXT = {
  heading: 'ANOTHER COPY HAS THE SAVE',
  bodyWeb: 'Another tab or window saved after this one. This copy stopped so that it does not write over that save.',
  bodyNative: 'This copy of DAEMON // 0 has stopped so that it does not write over your save. Close the app and open it again.',
  reload: '[ RELOAD ]',
  reloadName: 'Reload: continue from the latest save',
  after: 'Reload to continue from that save. Play here since this copy last saved is not kept.',
} as const;
