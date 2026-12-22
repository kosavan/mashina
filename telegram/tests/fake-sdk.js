import { isDeepStrictEqual } from "node:util";

export class EndpointError extends Error {
  constructor(message, parameters) {
    super(message);
    this.parameters = parameters;
  }
}

const values = new Map();
export const kv = {
  clear: () => values.clear(),
  async get(key) {
    return structuredClone(values.get(key) ?? null);
  },
  async compareAndSwap(key, expected, next) {
    const value = values.get(key) ?? null;
    if (!isDeepStrictEqual(value, expected)) return { ok: false, value };
    if (Buffer.byteLength(JSON.stringify(next)) > 65536) {
      throw Object.assign(new Error("Value too large"), {
        type: "LIMIT_EXCEEDED",
        parameters: { limit: "value_size" },
      });
    }
    values.set(key, structuredClone(next));
    return { ok: true, value: next };
  },
};

const temporary = new Map();
export const cache = {
  clear: () => temporary.clear(),
  async get(key) {
    return temporary.get(key) ?? null;
  },
  async set(key, value) {
    temporary.set(key, value);
  },
};

export const api = {
  async getMe() {
    return { username: "ExampleBot" };
  },
  async sendMessage() {
    throw new Error("Unexpected message");
  },
};
