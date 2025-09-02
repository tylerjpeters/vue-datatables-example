// Type definitions for consumers that want typings
export type Representative = {
  name: string;
  image: string;
};
export type Country = {
  name: string;
  code: string;
};
export type Customer = {
  id: number;
  name: string;
  country: Country;
  company: string;
  date: string | Date;
  status: 'unqualified' | 'qualified' | 'new' | 'negotiation' | 'renewal' | 'proposal';
  verified: boolean;
  activity: number;
  representative: Representative;
  balance: number;
};

// Re-export the existing JS implementation so we don't duplicate 9k lines of data.
// @ts-ignore - JS module without types; suppress circular alias warnings from vue-tsc
export { CustomerService } from './CustomerService.js';