import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';

// The JSON tags of ComplianceReport in iGuard/checks/checks.go
const AGENT_NAMES = new Map(Object.entries({
  agent_version: 'agentVersion',
  os_version: 'osVersion',
  disk_encryption: 'diskEncryption',
  screen_lock: 'screenLock',
  antivirus_enabled: 'antivirusEnabled',
  os_up_to_date: 'osUpToDate',
  password_manager: 'passwordManager',
  screen_lock_timeout: 'screenLockTimeout',
  ssh_root_login_disabled: 'sshRootLoginDisabled',
  firewall_active: 'firewallActive',
  pending_patches: 'pendingPatches',
  open_ports: 'openPorts',
  raw_data: 'rawData',
}));
// Sent by the agent and not used: the device was registered with its system, and the score is computed here
const NOT_USED = new Set(['os', 'arch', 'compliance_score']);

/**
 * The agent writes its report in snake_case and the API documents camelCase: rename before validation.
 * Anything else, including a name given both ways, is left as sent for the validation to refuse.
 * A list is refused here: every field of the report is optional, so the validation would take it.
 */
@Injectable()
export class AgentReportInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest();
    const body = request.body;
    if (Array.isArray(body)) {
      throw new BadRequestException(['report must be an object']);
    }
    if (body && typeof body === 'object') {
      request.body = Object.fromEntries(
        Object.entries(body)
          .filter(([name]) => !NOT_USED.has(name))
          .map(([name, value]) => {
            const renamed = AGENT_NAMES.get(name);
            return [renamed && !(renamed in body) ? renamed : name, value];
          }),
      );
    }
    return next.handle();
  }
}
