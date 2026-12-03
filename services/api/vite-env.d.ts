declare module '*.css';

declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}

declare module '*.webp' {
  const src: string;
  export default src;
}
