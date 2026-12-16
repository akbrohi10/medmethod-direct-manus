import path from "node:path";
import type { Plugin } from "vite";

export const REDESIGN_DEVELOPMENT_PREAMBLE = `  <script type="module">
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {};
    window.$RefreshSig$ = () => (type) => type;
    window.__vite_plugin_react_preamble_installed__ = true;
  </script>
`;

export function stripRedesignDevelopmentPreamble(html: string): string {
  if (html.split(REDESIGN_DEVELOPMENT_PREAMBLE).length !== 2) {
    throw new Error("Unexpected redesign deposit development preamble");
  }
  return html.replace(REDESIGN_DEVELOPMENT_PREAMBLE, "");
}

export function redesignDepositBuildPlugin(projectRoot: string): Plugin {
  const entry = path.resolve(projectRoot, "client/src/redesign/components/hormone-deposit-form.html");
  return {
    name: "redesign-deposit-production-entry",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      handler(html, context) {
        return context.filename === entry ? stripRedesignDevelopmentPreamble(html) : html;
      },
    },
  };
}
