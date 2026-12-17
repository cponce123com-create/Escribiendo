import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ headers: new Headers(), secret: "uno" }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => m.headers) }));
vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({ TRUSTED_PROXY_HOPS: 1, EXPORT_SIGNING_SECRET: m.secret }),
}));
import { resolveProxyIp, getRequestContext } from "./request-context";
describe("IP del proxy", () => {
  it("cuenta desde la derecha y no confía en un prefijo del cliente", () => {
    expect(resolveProxyIp("1.2.3.4, 9.9.9.9", 1)).toBe("9.9.9.9");
    expect(resolveProxyIp("8.8.8.8, 1.2.3.4, 9.9.9.9", 1)).toBe("9.9.9.9");
    expect(resolveProxyIp("1.2.3.4, 9.9.9.9", 2)).toBe("1.2.3.4");
    expect(resolveProxyIp("9.9.9.9", 3)).toBe("9.9.9.9");
  });
  it("descarta basura en la posición de confianza sin desplazarla", () => {
    expect(resolveProxyIp("1.2.3.4, basura", 1)).toBeNull();
    expect(resolveProxyIp("1.2.3.4, ", 1)).toBeNull();
    expect(resolveProxyIp("127.0.0.1:3000", 1)).toBeNull();
    expect(resolveProxyIp(null, 1)).toBeNull();
    expect(resolveProxyIp("9.9.9.9", 0)).toBeNull();
  });
  it("normaliza IPv6 equivalente para que no rote el límite", () => {
    expect(resolveProxyIp("2001:0db8:0000:0000:0000:0000:0000:0001", 1)).toBe("2001:db8::1");
  });
  it("sin cabecera no fabrica una IP", async () => {
    expect(await getRequestContext()).toMatchObject({ ip: null, ipHash: null });
  });
  it("la huella de la IP depende del secreto: no se puede deshacer probando direcciones", async () => {
    m.headers = new Headers({ "x-forwarded-for": "9.9.9.9" });
    const first = (await getRequestContext()).ipHash;
    expect(first).toMatch(/^[0-9a-f]{64}$/u);
    expect((await getRequestContext()).ipHash).toBe(first);
    m.secret = "dos";
    expect((await getRequestContext()).ipHash).not.toBe(first);
  });
});
