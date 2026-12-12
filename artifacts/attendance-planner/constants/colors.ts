/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens mirror the naming conventions used in web artifacts (index.css)
 * so that multi-artifact projects share a cohesive visual identity.
 *
 * Replace the placeholder values below with values that match the project's
 * brand. If a sibling web artifact exists, read its index.css and convert the
 * HSL values to hex so both artifacts use the same palette.
 *
 * To add dark mode, add a `dark` key with the same token names.
 * The useColors() hook will automatically pick it up.
 */

const colors = {
  light: {
    text: '#233754',
    tint: '#3266cf',
    background: '#f3f6fc',
    foreground: '#233754',
    card: '#ffffff',
    cardForeground: '#233754',
    primary: '#3266cf',
    primaryForeground: '#ffffff',
    secondary: '#e4edff',
    secondaryForeground: '#355486',
    muted: '#edf1f7',
    mutedForeground: '#738198',
    accent: '#f4e1d7',
    accentForeground: '#8a4e37',
    destructive: '#b94e49',
    destructiveForeground: '#ffffff',
    border: '#dce4f0',
    input: '#d5dfed',
  },

  radius: 18,
};

export default colors;
