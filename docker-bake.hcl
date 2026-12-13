variable "IMAGE_PREFIX" {
  default = "qllh"
}

variable "IMAGE_TAG" {
  default = "ci"
}

variable "CACHE_ENABLED" {
  type    = bool
  default = false
}

variable "CACHE_WRITE" {
  type    = bool
  default = false
}

group "ci" {
  targets = ["web", "worker", "development"]
}

group "release" {
  targets = ["web", "worker", "migrate"]
}

target "web" {
  target     = "web"
  tags       = ["${IMAGE_PREFIX}-web:${IMAGE_TAG}"]
  cache-from = CACHE_ENABLED ? ["type=gha,scope=web,timeout=90s"] : []
  cache-to   = CACHE_ENABLED && CACHE_WRITE ? ["type=gha,scope=web,mode=max,timeout=2m,ignore-error=true"] : []
}

target "worker" {
  target     = "worker"
  tags       = ["${IMAGE_PREFIX}-worker:${IMAGE_TAG}"]
  cache-from = CACHE_ENABLED ? ["type=gha,scope=worker,timeout=90s"] : []
  cache-to   = CACHE_ENABLED && CACHE_WRITE ? ["type=gha,scope=worker,mode=max,timeout=2m,ignore-error=true"] : []
}

target "development" {
  target     = "development"
  tags       = ["${IMAGE_PREFIX}-development:${IMAGE_TAG}"]
  cache-from = CACHE_ENABLED ? ["type=gha,scope=web,timeout=90s"] : []
}

target "migrate" {
  target     = "tools"
  tags       = ["${IMAGE_PREFIX}-migrate:${IMAGE_TAG}"]
  cache-from = CACHE_ENABLED ? ["type=gha,scope=worker,timeout=90s"] : []
}
