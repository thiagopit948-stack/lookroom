import type { Database, Json } from '@/lib/supabase/database.types';

/**
 * Extensão estrita de tipagem local representando as tabelas e RPCs da Migração 0002
 * enquanto sua aplicação aguarda aprovação para regeneração oficial via `generate_typescript_types`.
 */
export type Phase3Database = Omit<Database, 'public'> & {
  public: {
    Tables: Database['public']['Tables'] & {
      user_blocks: {
        Row: {
          blocker_id: string;
          blocked_id: string;
          created_at: string;
        };
        Insert: {
          blocker_id: string;
          blocked_id: string;
          created_at?: string;
        };
        Update: {
          blocker_id?: string;
          blocked_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      follows: {
        Row: {
          follower_id: string;
          following_id: string;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          follower_id: string;
          following_id: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          follower_id?: string;
          following_id?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      posts: {
        Row: {
          id: string;
          author_id: string;
          caption: string;
          is_hidden_by_moderation: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          caption?: string;
          is_hidden_by_moderation?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          author_id?: string;
          caption?: string;
          is_hidden_by_moderation?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      post_images: {
        Row: {
          id: string;
          post_id: string;
          storage_path: string;
          mime_type: string;
          width: number;
          height: number;
          byte_size: number;
          sort_order: number;
          alt_text: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          storage_path: string;
          mime_type: string;
          width: number;
          height: number;
          byte_size: number;
          sort_order: number;
          alt_text?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          post_id?: string;
          storage_path?: string;
          mime_type?: string;
          width?: number;
          height?: number;
          byte_size?: number;
          sort_order?: number;
          alt_text?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          id: string;
          slug: string;
          display_label: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          display_label: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          display_label?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      post_tags: {
        Row: {
          post_id: string;
          tag_id: string;
          created_at: string;
        };
        Insert: {
          post_id: string;
          tag_id: string;
          created_at?: string;
        };
        Update: {
          post_id?: string;
          tag_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Database['public']['Views'];
    Functions: Database['public']['Functions'] & {
      create_look_post: {
        Args: {
          p_caption: string;
          p_images: Json;
          p_tags?: string[];
        };
        Returns: string;
      };
      update_look_post: {
        Args: {
          p_post_id: string;
          p_caption: string;
          p_tags?: string[];
        };
        Returns: string;
      };
    };
    Enums: Database['public']['Enums'];
    CompositeTypes: Database['public']['CompositeTypes'];
  };
};
