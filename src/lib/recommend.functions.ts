import { generateText, gateway, Output } from "ai";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { anywayFeatures } from "./features";

export type Recommendation = { id: string; name: string; reason: string };

const recommendationSchema = z.object({
  picks: z.array(z.object({ id: z.string(), reason: z.string().min(1).max(220) })).max(3),
});

export const recommendFeatures = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const { workflow } = z.object({ workflow: z.string().trim().min(10).max(1200) }).parse(input);
    return { workflow };
  })
  .handler(async ({ data }): Promise<{ recommendations: Recommendation[]; error?: string }> => {
    const catalog = anywayFeatures
      .map((feature) => `${feature.id}: ${feature.name} — ${feature.text}`)
      .join("\n");

    try {
      const { output } = await generateText({
        model: gateway("anthropic/claude-sonnet-5.5"),
        maxRetries: 0,
        output: Output.object({ schema: recommendationSchema }),
        system:
          "Recommend up to three Anyway features from the supplied catalog. Only use catalog IDs and never invent features, prices, or claims. Give each pick one short sentence (25 words maximum) tied to the user's workflow.\n\nCatalog:\n" +
          catalog,
        prompt: `Workflow: ${data.workflow}`,
      });

      const recommendations = (output?.picks ?? [])
        .map((pick): Recommendation | null => {
          const feature = anywayFeatures.find((item) => item.id === pick.id);
          return feature ? { id: feature.id, name: feature.name, reason: pick.reason } : null;
        })
        .filter((item): item is Recommendation => item !== null)
        .slice(0, 3);

      return recommendations.length
        ? { recommendations }
        : { recommendations, error: "No match found. Try adding more detail." };
    } catch {
      return {
        recommendations: [],
        error: "Recommendations are unavailable right now. Please try again shortly.",
      };
    }
  });
