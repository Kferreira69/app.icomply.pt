/**
 * Price of the AI Copilot add-on (euros, without VAT). With the organisation's own AI key the usage is paid
 * by the customer straight to the provider, so the add-on is cheaper (decision of 2026-12-02).
 */
export const AI_COPILOT = {
  key: 'ai_copilot',
  label: 'AI Copilot',
  monthlyPrice: 99,
  annualPrice: 990,
  ownKeyMonthlyPrice: 49,
  ownKeyAnnualPrice: 490,
} as const;

/**
 * Moves an organisation's AI Copilot between the two standard prices when it saves or removes its own key.
 * A price that is neither of them was agreed with the customer and is left alone.
 */
export async function syncAiCopilotPrice(prisma: any, organizationId: string, hasOwnKey: boolean): Promise<void> {
  const license = await prisma.license.findUnique({ where: { organizationId } });
  if (!license) return;
  const listed = await prisma.addonCatalogueItem.findUnique({ where: { key: AI_COPILOT.key } });
  const standard = listed ? Number(listed.monthlyPrice) : AI_COPILOT.monthlyPrice;
  const own = AI_COPILOT.ownKeyMonthlyPrice;
  await prisma.licenseAddon.updateMany({
    where: { licenseId: license.id, addonKey: AI_COPILOT.key, price: hasOwnKey ? standard : own },
    data: { price: hasOwnKey ? own : standard },
  });
}
