/** Empty associations until the signed customer builds have real identifiers. */
export function customerLinks(env: Record<string, string | undefined>) {
  const app = env.IOS_CUSTOMER_APP_ID ?? '';
  const pkg = env.ANDROID_CUSTOMER_PACKAGE ?? '';
  const sha = env.ANDROID_CUSTOMER_SHA256 ?? '';
  const paths = ['/orders/*', '/group/*', '/login/google', '/verify', '/reset'].flatMap((p) => [p, '/en' + p]);
  return {
    apple: { applinks: { apps: [], details: /^[A-Z0-9]{10}\.[\w.-]+$/.test(app) ? [{ appID: app, paths }] : [] } },
    android:
      /^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(pkg) && /^(?:[\da-f]{2}:){31}[\da-f]{2}$/i.test(sha)
        ? [
            {
              relation: ['delegate_permission/common.handle_all_urls'],
              target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: [sha] },
            },
          ]
        : [],
  };
}
