// ── Vendor Security add-on ────────────────────────────────────
// Open to everyone: sending the standard questionnaire, reading answers, scores and files already received.
// Only with the add-on: own templates, periodic reassessment and evidence uploads. Nothing is ever deleted when the
// add-on stops: it can be switched on again and everything is where it was.
import { ForbiddenException } from '@nestjs/common';
import type { LicensingService } from '../licensing/licensing.service';

export const VENDOR_ADDON_KEY = 'vendor_security';

export const hasVendorAddon = (licensing: LicensingService, organizationId: string) =>
  licensing.hasActiveAddon(organizationId, VENDOR_ADDON_KEY);

export async function assertVendorAddon(licensing: LicensingService, organizationId: string) {
  if (!(await hasVendorAddon(licensing, organizationId))) {
    throw new ForbiddenException('Disponível com o add-on Vendor Security Assessments.');
  }
}
