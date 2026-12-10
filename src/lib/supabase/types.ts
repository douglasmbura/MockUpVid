// Hand-written to match supabase/migrations. Regenerate with `supabase gen types typescript` once linked.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type PlanColumn = "free" | "starter" | "premium";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          plan: PlanColumn;
          paddle_customer_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          plan?: PlanColumn;
          paddle_customer_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          paddle_customer_id: string | null;
          status: string;
          plan: "starter" | "premium";
          price_id: string | null;
          current_period_end: string | null;
          scheduled_change: Json | null;
          last_event_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          user_id: string;
          paddle_customer_id?: string | null;
          status: string;
          plan: "starter" | "premium";
          price_id?: string | null;
          current_period_end?: string | null;
          scheduled_change?: Json | null;
          last_event_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["subscriptions"]["Insert"]>;
        Relationships: [];
      };
      guest_usage: {
        Row: { id: number; visitor_hash: string; url: string; created_at: string };
        Insert: { visitor_hash: string; url: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["guest_usage"]["Insert"]>;
        Relationships: [];
      };
      usage_events: {
        Row: { id: number; user_id: string; kind: string; url: string; created_at: string };
        Insert: { user_id: string; kind?: string; url: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["usage_events"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      consume_guest_capture: {
        Args: { p_visitor_hash: string; p_url: string; p_per_visitor: number; p_total: number };
        Returns: Json;
      };
      consume_capture: {
        Args: { p_user_id: string; p_url: string; p_limit: number };
        Returns: Json;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
