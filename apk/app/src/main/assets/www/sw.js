/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "a9dbbd4c93ca4f91ddbd9da9af19366e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "1d028f45cb08cf88da6ff29d1473c361"
  }, {
    "url": "pwa-192x192.png",
    "revision": "26da68bb4ccd1454d5cb4bc0735e12e9"
  }, {
    "url": "logo.svg",
    "revision": "0b4587c3f79824b25883b84092f04def"
  }, {
    "url": "index.html",
    "revision": "b68e1b0c68a5f595eaaa219649dafd44"
  }, {
    "url": "favicon.png",
    "revision": "bd1018ebbb3201c2c912376f842788dc"
  }, {
    "url": "favicon.ico",
    "revision": "bd1018ebbb3201c2c912376f842788dc"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "ff137acdf6da611bebc89cd82812dd59"
  }, {
    "url": "404.html",
    "revision": "aa209ba8f4a35a425c14960723f202ae"
  }, {
    "url": "assets/vendor-pdf-CgI92xlT.js",
    "revision": null
  }, {
    "url": "assets/vendor-motion-dqxZtb-e.js",
    "revision": null
  }, {
    "url": "assets/vendor-icons-DTUE93Yb.js",
    "revision": null
  }, {
    "url": "assets/vendor-charts-D-0t2X0u.js",
    "revision": null
  }, {
    "url": "assets/purify.es-DedTAGkB.js",
    "revision": null
  }, {
    "url": "assets/index.es-pE2WV8ri.js",
    "revision": null
  }, {
    "url": "assets/index-DX_iXFlp.js",
    "revision": null
  }, {
    "url": "assets/index-BwSjawCf.css",
    "revision": null
  }, {
    "url": "assets/html2canvas.esm-QH1iLAAe.js",
    "revision": null
  }, {
    "url": "assets/csvExport-Cq1mSqNJ.js",
    "revision": null
  }, {
    "url": "assets/YearlySummaryPage-TGB6PbLL.js",
    "revision": null
  }, {
    "url": "assets/ShoppingGroceriesPage-BbDpVnOG.js",
    "revision": null
  }, {
    "url": "assets/SettingsPage-WUxOXT-g.js",
    "revision": null
  }, {
    "url": "assets/ReportsPage-2hk-gldn.js",
    "revision": null
  }, {
    "url": "assets/RemindersPage-C6nKC_QJ.js",
    "revision": null
  }, {
    "url": "assets/MonthlySummaryPage-CrAgi4hk.js",
    "revision": null
  }, {
    "url": "assets/aistudio/financialfree_cat_404_3cdc6f47.html",
    "revision": null
  }, {
    "url": "assets/aistudio/financialfree_404_fixed_f0dea014.html",
    "revision": null
  }, {
    "url": "assets/aistudio/financialfree_404_advanced_ece0ff40.html",
    "revision": null
  }, {
    "url": "assets/aistudio/921c8eff-fbd4-4c37-9364-c779d7e2fc2a_en_673bfb76.html",
    "revision": null
  }, {
    "url": "assets/aistudio/523a29f5-dc6a-46f6-9699-31fab9b7fc39_en_feb1f319.html",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "ff137acdf6da611bebc89cd82812dd59"
  }, {
    "url": "favicon.ico",
    "revision": "bd1018ebbb3201c2c912376f842788dc"
  }, {
    "url": "favicon.png",
    "revision": "bd1018ebbb3201c2c912376f842788dc"
  }, {
    "url": "logo.svg",
    "revision": "0b4587c3f79824b25883b84092f04def"
  }, {
    "url": "pwa-192x192.png",
    "revision": "26da68bb4ccd1454d5cb4bc0735e12e9"
  }, {
    "url": "pwa-512x512.png",
    "revision": "1d028f45cb08cf88da6ff29d1473c361"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "a9dbbd4c93ca4f91ddbd9da9af19366e"
  }, {
    "url": "manifest.webmanifest",
    "revision": "7d848589729c9faf147d94980a6d80c7"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//]
  }));

}));
