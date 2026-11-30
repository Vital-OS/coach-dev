// Referenz fuer Supabase-Projekt "vos" (Stand 2026-11-30, Migrationen 0001, 0002 und 0004).
// Nur Referenz fuer Editor/TypeScript-Checks; das Projekt ist JavaScript.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      coach_clients: {
        Row: {
          client_id: string
          coach_id: string
          created_at: string
          status: string
        }
        Insert: {
          client_id: string
          coach_id: string
          created_at?: string
          status?: string
        }
        Update: {
          client_id?: string
          coach_id?: string
          created_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_clients_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          role: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          role?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      desk_workspace_links: {
        Row: {
          role: string
          vos_desk: string
          coach_workspace: string | null
        }
        Insert: {
          role: string
          vos_desk: string
          coach_workspace?: string | null
        }
        Update: {
          role?: string
          vos_desk?: string
          coach_workspace?: string | null
        }
        Relationships: []
      }
      the_fire_enrollments: {
        Row: {
          actual_start_date: string | null
          buyer_email: string
          calendly_booking_url: string | null
          calendly_event_uri: string | null
          created_at: string
          id: string
          paid_at: string
          participant_email: string | null
          payment_provider: string
          payment_reference: string
          purchase_kind: string
          redeemed_at: string | null
          scheduled_start_at: string | null
          stripe_promotion_code_id: string | null
          upgrade_expires_on: string | null
          upgrade_redeemed_at: string | null
          voucher_token_hash: string | null
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type Profile = Database["public"]["Tables"]["profiles"]["Row"]
export type CoachClient = Database["public"]["Tables"]["coach_clients"]["Row"]
