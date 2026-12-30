import { SupportTicket, TicketMessage } from '../types';
import { dbClient, getAuthToken } from './db/dbClient';

const TICKETS_EVENT = 'tgex_support_tickets_updated';

class TicketService {
  private tickets: SupportTicket[] = [];

  private emit(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(TICKETS_EVENT));
      window.dispatchEvent(new Event('tgex_database_updated'));
    }
  }

  private replaceTicket(updated: SupportTicket | null | undefined): void {
    if (!updated?.id) return;
    const idx = this.tickets.findIndex(t => t.id === updated.id);
    if (idx === -1) this.tickets.unshift(updated);
    else this.tickets[idx] = updated;
    this.emit();
  }

  /** Load tickets from SQL (own tickets for members, all tickets for admins). */
  async refreshTickets(): Promise<SupportTicket[]> {
    const res = await dbClient.getTickets();
    if (res.ok && Array.isArray(res.body?.data)) {
      this.tickets = res.body.data as SupportTicket[];
      this.emit();
    }
    return this.getAllTickets();
  }

  getAllTickets(): SupportTicket[] {
    return this.tickets.map(t => ({ ...t, messages: [...(t.messages || [])] }));
  }

  getUserTickets(userId: string): SupportTicket[] {
    const key = String(userId || '').toLowerCase();
    return this.getAllTickets().filter(t =>
      String(t.userId || '').toLowerCase() === key ||
      (!!t.userEmail && t.userEmail.toLowerCase() === key)
    );
  }

  getTicketById(ticketId: string): SupportTicket | undefined {
    return this.getAllTickets().find(t => t.id === ticketId);
  }

  async createTicket(
    userId: string,
    userEmail: string,
    userFullName: string,
    category: string,
    description: string,
    imageUrl?: string
  ): Promise<SupportTicket> {
    const payload = { userId, userEmail, userFullName, category, description, imageUrl };
    const res = getAuthToken()
      ? await dbClient.createTicket(payload)
      : await dbClient.createPublicTicket(payload);
    if (!res.ok || !res.body?.data) {
      throw new Error(res.body?.message || 'ایجاد تیکت پشتیبانی ناموفق بود.');
    }
    const created = res.body.data as SupportTicket;
    this.replaceTicket(created);
    return created;
  }

  async addMessage(ticketId: string, sender: 'user' | 'admin', senderName: string, message: string): Promise<boolean> {
    const res = await dbClient.addTicketMessage(ticketId, message);
    if (!res.ok || !res.body?.data) return false;
    this.replaceTicket(res.body.data as SupportTicket);
    return true;
  }

  async endTicket(ticketId: string): Promise<boolean> {
    const res = await dbClient.endTicket(ticketId);
    if (!res.ok || !res.body?.data) return false;
    this.replaceTicket(res.body.data as SupportTicket);
    return true;
  }

  async rateTicket(ticketId: string, ratingPoints: number): Promise<boolean> {
    const res = await dbClient.rateTicket(ticketId, ratingPoints);
    if (!res.ok || !res.body?.data) return false;
    this.replaceTicket(res.body.data as SupportTicket);
    return true;
  }
}

export const ticketService = new TicketService();
