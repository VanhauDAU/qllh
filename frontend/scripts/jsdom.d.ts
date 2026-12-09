// Khai báo tối thiểu cho script import asset; jsdom là devDependency ở root, không có @types.
declare module "jsdom" {
  export class JSDOM {
    constructor(html: string, options?: { contentType?: string });
    window: Window & typeof globalThis;
  }
}
