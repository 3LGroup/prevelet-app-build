import { ScrollViewStyleReset } from 'expo-router/html';

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <ScrollViewStyleReset />
        {/* Apple-native system font on web (SF Pro / San Francisco stack). */}
        <style dangerouslySetInnerHTML={{ __html: `
          body, input, textarea, button, select {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", "Segoe UI", Roboto, system-ui, sans-serif;
            -webkit-font-smoothing: antialiased;
            text-rendering: optimizeLegibility;
          }
          /* Native feel: no tap highlight, no focus rings (keyboard focus-visible kept). */
          * { -webkit-tap-highlight-color: transparent; }
          :focus { outline: none; }
          :focus:not(:focus-visible) { outline: none; }
          /* A hint reads in its own language's direction: an empty field counts as English,
             which put the 6 of an Arabic "6 characters" at the wrong end. */
          ::placeholder { unicode-bidi: plaintext; }
        ` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
