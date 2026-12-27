import type {
  AuditLogsRepository,
  CustomerProfilesRepository,
  OtpCodesRepository,
  RepositoryRegistry,
  SellersRepository,
  SessionsRepository,
  ShopsRepository,
  TailorsRepository,
  UsersRepository,
} from '../../../shared/repository/interfaces.ts';

export interface AuthRepositories {
  users: UsersRepository;
  otp_codes: OtpCodesRepository;
  sessions: SessionsRepository;
  audit_logs: AuditLogsRepository;
  customer_profiles: CustomerProfilesRepository;
  sellers: SellersRepository;
  tailors: TailorsRepository;
  shops?: ShopsRepository;
}

export function pickAuthRepositories(registry: RepositoryRegistry): AuthRepositories {
  return {
    users: registry.users,
    otp_codes: registry.otp_codes,
    sessions: registry.sessions,
    audit_logs: registry.audit_logs,
    customer_profiles: registry.customer_profiles,
    sellers: registry.sellers,
    tailors: registry.tailors,
    shops: registry.shops,
  };
}
