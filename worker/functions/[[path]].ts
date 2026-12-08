import { handleFetch } from '../src/index';

export const onRequest: PagesFunction<Env> = async (context) => {
  return handleFetch(context.request, context.env, context);
};
