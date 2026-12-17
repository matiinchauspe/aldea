// Bun's bundler resolves these imports, an asset to its served URL; TypeScript needs to be told they exist.
declare module "*.css";
declare module "*.svg" {
  const url: string;
  export default url;
}
declare module "*.wav" {
  const url: string;
  export default url;
}
