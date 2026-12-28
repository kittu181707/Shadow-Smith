/** Where textures and sounds live. The web build serves /assets; Studio swaps in its own resolver. */
type Resolver = (path: string) => string | Promise<string>;
let resolver: Resolver = (path) => './' + path;
export const setResolver = (fn: Resolver) => {
  resolver = fn;
};
export const resolve = async (path: string) => resolver(path);

let pending = 0,
  finished = 0;
export const progress = () => (pending ? finished / pending : 1);
export async function track<V>(job: Promise<V>): Promise<V | undefined> {
  pending++;
  try {
    return await job;
  } catch (err) {
    console.error('Asset failed', err);
    return undefined;
  } finally {
    finished++;
  }
}
