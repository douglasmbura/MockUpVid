import type { Cycle, PaidPlanId, PlanId, Product } from "@/lib/plans";

// Hand-written to match supabase/migrations. Regenerate with `supabase gen types typescript` once linked.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Timestamps & {
          id: string;
          email: string | null;
          /** A plan given by hand; paid plans come from `payments`. */
          plan: PlanId;
          custom_videos: number | null;
          custom_screenshots: number | null;
          paystack_customer_code: string | null;
          logo_url: string | null;
        };
        Insert: { id: string };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>;
        Relationships: [];
      };
      payments: {
        Row: {
          reference: string;
          user_id: string | null;
          email: string;
          product: Product;
          cycle: Cycle | null;
          renews: boolean;
          amount: number;
          currency: string;
          status: "pending" | "paid" | "refunded" | "mismatch";
          pack_videos: number;
          pack_screenshots: number;
          period_start: string | null;
          period_end: string | null;
          paid_at: string | null;
          created_at: string;
        };
        Insert: Pick<Database["public"]["Tables"]["payments"]["Row"], "reference" | "email" | "product" | "amount" | "currency"> &
          Partial<Database["public"]["Tables"]["payments"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["payments"]["Row"]>;
        Relationships: [];
      };
      paystack_subscriptions: {
        Row: Timestamps & { code: string; user_id: string; plan: PaidPlanId; cycle: Cycle; status: string };
        Insert: { code: string; user_id: string; plan: PaidPlanId; cycle: Cycle; status?: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["paystack_subscriptions"]["Row"]>;
        Relationships: [];
      };
      render_jobs: {
        Row: {
          id: string;
          user_id: string | null;
          visitor_hash: string | null;
          url: string;
          style: string;
          aspect: string;
          watermark: boolean;
          status: string;
          progress: number;
          stage: string | null;
          error: string | null;
          title: string | null;
          outputs: Json;
          is_public: boolean;
          attempts: number;
          worker_id: string | null;
          created_at: string;
          started_at: string | null;
          heartbeat_at: string | null;
          finished_at: string | null;
          voice: string | null;
          music: string | null;
          captions: boolean;
          script: Json | null;
          priority: number;
          logo_url: string | null;
          usage_event_id: number | null;
        };
        Insert: {
          url: string;
          style?: string;
          aspect?: string;
          watermark?: boolean;
          voice?: string | null;
          music?: string | null;
          captions?: boolean;
          script?: Json | null;
          user_id?: string | null;
          visitor_hash?: string | null;
          status?: string;
          is_public?: boolean;
          priority?: number;
          logo_url?: string | null;
          usage_event_id?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["render_jobs"]["Row"]>;
        Relationships: [];
      };
      music_tracks: {
        Row: {
          id: string;
          title: string;
          artist: string;
          mood: string;
          duration_sec: number;
          url: string;
          license: string;
          source_url: string | null;
          sort: number;
          enabled: boolean;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["music_tracks"]["Row"], "created_at" | "sort" | "enabled" | "source_url"> & {
          sort?: number;
          enabled?: boolean;
          source_url?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["music_tracks"]["Row"]>;
        Relationships: [];
      };
      worker_heartbeats: {
        Row: { id: string; started_at: string; last_seen: string; jobs_done: number; last_error: string | null };
        Insert: { id: string; started_at?: string; last_seen?: string; jobs_done?: number; last_error?: string | null };
        Update: Partial<Database["public"]["Tables"]["worker_heartbeats"]["Insert"]>;
        Relationships: [];
      };
      guest_usage: {
        Row: { id: number; visitor_hash: string; url: string; created_at: string };
        Insert: { visitor_hash: string; url: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["guest_usage"]["Insert"]>;
        Relationships: [];
      };
      usage_events: {
        Row: { id: number; user_id: string; kind: string; url: string; units: number; source: string; created_at: string };
        Insert: { user_id: string; kind?: string; url: string; units?: number; source?: string; created_at?: string };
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
      usage_summary: { Args: { p_user_id: string; p_since: string }; Returns: Json };
      consume_usage: {
        Args: { p_user_id: string; p_kind: string; p_url: string; p_units: number; p_since: string; p_limit: number; p_sources: string[] };
        Returns: Json;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
