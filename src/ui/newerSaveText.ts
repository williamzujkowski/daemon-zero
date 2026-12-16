/** The newer-save screen's words (#736, spec revision 4 sections 3 and 5 as amended by revision 5 D6 and D12), in one place. */
export const NEWER_SAVE_TEXT = {
  heading: 'SAVE FROM A NEWER VERSION',
  bodyWeb: 'Your save was made by a newer version of DAEMON // 0. This version cannot open it and has not changed it. ' +
    'Update to keep playing. If the game is open in other tabs, close them first.',
  bodyNative: 'Your save was made by a newer version of DAEMON // 0. This version cannot open it and has not changed it. ' +
    'Install the latest version of the app to keep playing.',
  // D12: one word, so the caption stays on one line at 200% text and the button stays in the first view.
  reload: '[ UPDATE ]',
  reloadName: 'Update to the latest version',
  escape: '[ START A NEW RUN ]',
  escapeName: 'Start a new run: erases the newer save',
  lead: 'Cannot update? Start a new run instead. This erases the newer save.',
  checking: 'Checking for the latest version…',
  unreachable: 'The latest version could not be reached. Check your connection, then try again. Your save is unchanged.',
  newest: 'This is the newest version available right now, and it cannot open your save. A newer version may be available ' +
    'again later. Your save stays unchanged until then. To play now, start a new run, which erases the newer save.',
  stillOlder: 'The latest version was loaded, but it still cannot open your save. A newer version may come later. ' +
    'Your save stays unchanged until then.',
  confirmTitle: 'START A NEW RUN',
  confirmName: 'Start a new run',
  confirmDetail: 'Erase the save made by a newer version and start a new run from the beginning. There is one save slot, ' +
    'and this version cannot read that save, so it cannot be exported or kept.',
  noUndo: 'This cannot be undone: nothing can restore the newer save.',
} as const;
