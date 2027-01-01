export interface PythonFileMetadata {
  relative_path: string;
  module_name: string;
  package: string | null;
  is_package_init: boolean;
  size_bytes: number;
  line_count: number;
}

export interface RepositorySummary {
  repository_path: string;
  repository_name: string;
  total_files: number;
  total_packages: number;
  total_lines: number;
  total_size_bytes: number;
  packages: string[];
  warnings: string[];
}

export interface RepositoryScanResponse {
  summary: RepositorySummary;
  files: PythonFileMetadata[];
}
