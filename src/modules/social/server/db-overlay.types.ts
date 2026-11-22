import type { Database, Json } from '@/lib/supabase/database.types';

/**
 * Extensão estrita de tipagem local representando as tabelas e RPCs da Migração 0002
 * enquanto sua aplicação aguarda aprovação para regeneração oficial via `generate_typescript_types`.
 */
export type Phase3Database = Omit<Database, 'public'> & {
  public: {
    Tables: Omit<Database['public']['Tables'],'profiles'> & {
      profiles: Database['public']['Tables']['profiles'] & {
        Row: {avatar_path:string|null;banner_path:string|null};
        Update: {avatar_path?:string|null;banner_path?:string|null};
      };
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
          is_server_validated: boolean;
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
          is_server_validated?: boolean;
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
          is_server_validated?: boolean;
          created_at?: string;
        };
        Relationships: [{
          foreignKeyName: 'post_images_post_id_fkey';
          columns: ['post_id'];
          isOneToOne: false;
          referencedRelation: 'posts';
          referencedColumns: ['id'];
        }];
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
      trending_looks: {Args:{as_of:string;before_score:number|null;before_time:string|null;before_id:string|null;version:string|null;page_size:number};Returns:{id:string;author_id:string;caption:string;created_at:string;score:number;liked:boolean;revision:string}[]};
      trending_topics: {Args:{as_of:string;period_days:number;before_looks:number|null;before_authors:number|null;after_slug:string|null;version:string|null;page_size:number};Returns:{slug:string;looks:number;authors:number;position:number;revision:string}[]};
      suggested_profiles: {Args:{after_handle:string;page_size:number};Returns:{username:string;display_name:string}[]};
      discover_looks: {Args:{term:string;tag:string|null;look_id:string|null;before_time:string|null;before_id:string|null;page_size:number};Returns:{id:string;author_id:string;caption:string;created_at:string}[]};
      discover_tags: {Args:{term:string;after_slug:string;page_size:number};Returns:{slug:string}[]};
      social_directory: {Args:{term:string;page_size:number;anchor?:string;direction?:string;after_handle?:string};Returns:{username:string;display_name:string}[]};
      social_profile_state: {Args:{handle:string};Returns:Json};
      social_follow: {Args:{handle:string;action:string};Returns:undefined};
      social_like_states: {Args:{post_ids:string[]};Returns:{post_id:string;total:number;liked:boolean}[]};
      social_set_like: {Args:{target:string;desired:boolean};Returns:{post_id:string;total:number;liked:boolean}[]};
      create_validated_look_post: {
        Args: {
          p_actor_id: string;
          p_caption: string;
          p_images: Json;
          p_tags: string[];
        };
        Returns: string;
      };
      update_owned_look_post: {
        Args: {
          p_actor_id: string;
          p_post_id: string;
          p_caption: string;
          p_tags: string[];
        };
        Returns: string;
      };
      delete_owned_look_post: {
        Args: { p_actor_id: string; p_post_id: string };
        Returns: string[];
      };
    };
    Enums: Database['public']['Enums'];
    CompositeTypes: Database['public']['CompositeTypes'];
  };
};
