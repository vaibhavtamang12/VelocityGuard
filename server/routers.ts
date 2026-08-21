import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { fraudEngine } from "./fraud/engine";
import { generateEvidenceBoundExplanation } from "./fraud/explanation";
import { scenarioSchema } from "./fraud/validation";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  fraud: router({
    snapshot: publicProcedure.query(() => fraudEngine.snapshot()),
    runScenario: publicProcedure.input(scenarioSchema).mutation(({ input }) => {
      const results = fraudEngine.runScenario(input.scenario, input.count);
      return { processed: results.length, snapshot: fraudEngine.snapshot() };
    }),
    resetDemo: publicProcedure.mutation(() => {
      fraudEngine.reset();
      return fraudEngine.snapshot();
    }),
    configureRules: publicProcedure.input(z.object({ userTxPerMinute: z.number().int().min(1).max(100).optional(), ipTxPerMinute: z.number().int().min(1).max(500).optional(), deviceTxPerMinute: z.number().int().min(1).max(200).optional(), merchantTxPerMinute: z.number().int().min(10).max(1000).optional() })).mutation(({ input }) => fraudEngine.setThresholds(input)),
    setModelHealth: publicProcedure.input(z.object({ anomaly: z.boolean().optional(), supervised: z.boolean().optional(), explanation: z.boolean().optional() })).mutation(({ input }) => fraudEngine.setModelHealth(input)),
    enrichIncident: publicProcedure.input(z.object({ incidentId: z.string().min(1) })).mutation(async ({ input }) => fraudEngine.enrichIncident(input.incidentId, generateEvidenceBoundExplanation)),
  }),
});

export type AppRouter = typeof appRouter;
