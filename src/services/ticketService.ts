import { SupportTicket, TicketMessage } from '../types';
import { getDoc, setDoc } from './db/docStore';

const TICKETS_DOC_KEY = 'support_tickets';

class TicketService {
  private getStoredTickets(): SupportTicket[] {
    const stored = getDoc<SupportTicket[] | null>(TICKETS_DOC_KEY, null);
    if (Array.isArray(stored)) return stored;
    return [];
  }

  private saveTickets(tickets: SupportTicket[]) {
    setDoc(TICKETS_DOC_KEY, tickets);
    // Trigger window events to sync UI in real-time
    window.dispatchEvent(new Event('tgex_database_updated'));
    window.dispatchEvent(new Event('tgex_support_tickets_updated'));
  }

  getAllTickets(): SupportTicket[] {
    return this.getStoredTickets();
  }

  getUserTickets(userId: string): SupportTicket[] {
    return this.getStoredTickets().filter(t => t.userId === userId);
  }

  getTicketById(ticketId: string): SupportTicket | undefined {
    return this.getStoredTickets().find(t => t.id === ticketId);
  }

  createTicket(
    userId: string,
    userEmail: string,
    userFullName: string,
    category: string,
    description: string,
    imageUrl?: string
  ): SupportTicket {
    const tickets = this.getStoredTickets();
    const now = new Date();
    const persianDate = this.getPersianDateTimeString(now);

    const newTicket: SupportTicket = {
      id: `TCK-${Math.floor(1000 + Math.random() * 9000)}`,
      userId,
      userEmail,
      userFullName,
      category,
      description,
      imageUrl,
      createdAt: persianDate,
      updatedAt: persianDate,
      status: 'pending',
      messages: [
        {
          id: `msg-${Date.now()}`,
          sender: 'user',
          senderName: userFullName,
          message: description,
          createdAt: persianDate
        }
      ]
    };

    tickets.push(newTicket);
    this.saveTickets(tickets);
    return newTicket;
  }

  addMessage(ticketId: string, sender: 'user' | 'admin', senderName: string, message: string): boolean {
    const tickets = this.getStoredTickets();
    const ticketIdx = tickets.findIndex(t => t.id === ticketId);
    if (ticketIdx === -1) return false;

    const now = new Date();
    const persianDate = this.getPersianDateTimeString(now);

    const newMessage: TicketMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      sender,
      senderName,
      message,
      createdAt: persianDate
    };

    tickets[ticketIdx].messages.push(newMessage);
    tickets[ticketIdx].updatedAt = persianDate;
    
    // Auto status state transitions per requirements:
    if (sender === 'admin') {
      // "after each chat it form admin it make pending chat as readed and aswer"
      tickets[ticketIdx].status = 'read_and_answered';
    } else {
      tickets[ticketIdx].status = 'pending';
    }

    this.saveTickets(tickets);
    return true;
  }

  endTicket(ticketId: string): boolean {
    const tickets = this.getStoredTickets();
    const ticketIdx = tickets.findIndex(t => t.id === ticketId);
    if (ticketIdx === -1) return false;

    tickets[ticketIdx].status = 'ended';
    tickets[ticketIdx].updatedAt = this.getPersianDateTimeString(new Date());
    
    this.saveTickets(tickets);
    return true;
  }

  rateTicket(ticketId: string, ratingPoints: number): boolean {
    const tickets = this.getStoredTickets();
    const ticketIdx = tickets.findIndex(t => t.id === ticketId);
    if (ticketIdx === -1) return false;

    tickets[ticketIdx].ratingPoints = ratingPoints;
    this.saveTickets(tickets);
    return true;
  }

  private getPersianDateTimeString(date: Date): string {
    const optionDate = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
    const optionTime = { hour: '2-digit', minute: '2-digit' } as const;
    
    try {
      const pDate = new Intl.DateTimeFormat('fa-IR', optionDate).format(date);
      const pTime = new Intl.DateTimeFormat('fa-IR', optionTime).format(date);
      return `${pDate} ساعت ${pTime}`;
    } catch {
      return date.toLocaleString();
    }
  }
}

export const ticketService = new TicketService();
