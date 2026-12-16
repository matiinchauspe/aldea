// Bun's bundler resolves stylesheet and SVG imports, an SVG to its served URL; TypeScript needs to be told they exist.
declare module "*.css";
declare module "*.svg" {
  const url: string;
  export default url;
}
