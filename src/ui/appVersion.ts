/** The release version the Help page shows. A constant, not an import of package.json, because
 *  Metro bundles an imported JSON file whole (#784); tests/no-package-json-in-app.spec.ts keeps it
 *  equal to package.json, and tests/release-config.spec.ts keeps app.json equal to that. */
export const APP_VERSION = '0.2.0-rc.1';
