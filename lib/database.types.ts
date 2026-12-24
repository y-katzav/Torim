// Hand-written to mirror supabase/schema.sql.
// Can be replaced with `supabase gen types typescript` once a project exists.
//
// NOTE: `tranzila_pw_encrypted` and `tranzila_token` exist in Row types so the
// service-role (server) client can use them, but `authenticated` users have no
// column grant on them: browser queries must list columns explicitly
// (see SAFE_* column lists in lib/types.ts).

export type UserRole = 'provider' | 'client';
export type ProviderClientStatus = 'invited' | 'active' | 'blocked';
export type BookingStatus =
  | 'scheduled'
  | 'completed'
  | 'cancelled_free'
  | 'cancelled_charged'
  | 'charge_pending'
  | 'charge_failed';

type Timestamp = string;

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          role: UserRole;
          created_at: Timestamp;
        };
        Insert: {
          id: string;
          full_name?: string;
          email?: string | null;
          phone?: string | null;
          role: UserRole;
          created_at?: Timestamp;
        };
        Update: { full_name?: string; phone?: string | null };
        Relationships: [];
      };
      providers: {
        Row: {
          id: string;
          business_name: string;
          default_cancellation_pct: number;
          cancellation_fee_cap: number | null;
          free_cancel_hours: number;
          tranzila_supplier: string | null;
          tranzila_pw_encrypted: string | null;
          has_tranzila_password: boolean;
          created_at: Timestamp;
        };
        Insert: { id: string; business_name?: string };
        Update: {
          business_name?: string;
          default_cancellation_pct?: number;
          cancellation_fee_cap?: number | null;
          free_cancel_hours?: number;
          tranzila_supplier?: string | null;
          tranzila_pw_encrypted?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'providers_id_fkey';
            columns: ['id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      clients: {
        Row: { id: string; created_at: Timestamp };
        Insert: { id: string };
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: 'clients_id_fkey';
            columns: ['id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      services: {
        Row: {
          id: string;
          provider_id: string;
          title: string;
          price: number;
          duration_minutes: number;
          is_active: boolean;
          created_at: Timestamp;
        };
        Insert: {
          provider_id: string;
          title: string;
          price: number;
          duration_minutes: number;
          is_active?: boolean;
        };
        Update: {
          title?: string;
          price?: number;
          duration_minutes?: number;
          is_active?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'services_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'providers';
            referencedColumns: ['id'];
          },
        ];
      };
      provider_clients: {
        Row: {
          id: string;
          provider_id: string;
          client_id: string | null;
          status: ProviderClientStatus;
          invite_token: string | null;
          invited_name: string | null;
          invited_email: string | null;
          invited_phone: string | null;
          hidden_service_ids: string[];
          tranzila_token: string | null;
          card_expiry: string | null;
          card_last4: string | null;
          has_payment_method: boolean;
          terms_accepted_at: Timestamp | null;
          terms_accepted_ip: string | null;
          terms_pct_snapshot: number | null;
          terms_cap_snapshot: number | null;
          terms_free_hours_snapshot: number | null;
          token_setup_nonce_hash: string | null;
          token_setup_expires_at: Timestamp | null;
          created_at: Timestamp;
        };
        Insert: {
          provider_id: string;
          invited_name?: string | null;
          invited_email?: string | null;
          invited_phone?: string | null;
          hidden_service_ids?: string[];
        };
        Update: {
          status?: ProviderClientStatus;
          invited_name?: string | null;
          invited_email?: string | null;
          invited_phone?: string | null;
          hidden_service_ids?: string[];
          // service-role only:
          tranzila_token?: string | null;
          card_expiry?: string | null;
          card_last4?: string | null;
          terms_accepted_at?: Timestamp | null;
          terms_accepted_ip?: string | null;
          terms_pct_snapshot?: number | null;
          terms_cap_snapshot?: number | null;
          terms_free_hours_snapshot?: number | null;
          token_setup_nonce_hash?: string | null;
          token_setup_expires_at?: Timestamp | null;
        };
        Relationships: [
          {
            foreignKeyName: 'provider_clients_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'providers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'provider_clients_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      bookings: {
        Row: {
          id: string;
          provider_id: string;
          client_id: string;
          service_id: string;
          scheduled_at: Timestamp;
          ends_at: Timestamp;
          status: BookingStatus;
          service_title_snapshot: string;
          service_price_snapshot: number;
          cancellation_fee_pct_snapshot: number;
          cancellation_fee_cap_snapshot: number | null;
          free_cancel_hours_snapshot: number;
          duration_minutes_snapshot: number;
          charged_amount: number;
          tranzila_confirmation_code: string | null;
          tranzila_response_code: string | null;
          cancelled_at: Timestamp | null;
          created_at: Timestamp;
        };
        Insert: {
          provider_id?: string;
          client_id: string;
          service_id: string;
          scheduled_at: Timestamp;
        };
        Update: {
          status?: BookingStatus;
          // service-role only:
          charged_amount?: number;
          tranzila_response_code?: string | null;
          tranzila_confirmation_code?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'bookings_service_id_fkey';
            columns: ['service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'providers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_client_id_fkey';
            columns: ['client_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      get_invite_preview: {
        Args: { p_token: string };
        Returns: { business_name: string }[];
      };
      accept_invite: { Args: { p_token: string }; Returns: string };
      claim_pending_invites: { Args: Record<PropertyKey, never>; Returns: number };
      regenerate_invite_token: { Args: { p_provider_client_id: string }; Returns: string };
      get_cancellation_quote: {
        Args: { p_booking_id: string };
        Returns: { is_free: boolean; fee: number; free_until: Timestamp }[];
      };
      lock_booking_for_charge: {
        Args: { p_booking_id: string; p_actor: string };
        Returns: {
          booking_id: string;
          amount: number;
          supplier: string | null;
          password_encrypted: string | null;
          token: string;
          expdate: string;
        }[];
      };
      finalize_booking_charge: {
        Args: {
          p_booking_id: string;
          p_success: boolean;
          p_amount: number;
          p_response_code: string;
          p_confirmation_code: string | null;
        };
        Returns: Database['public']['Tables']['bookings']['Row'];
      };
    };
    Enums: {
      user_role: UserRole;
      provider_client_status: ProviderClientStatus;
      booking_status: BookingStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
