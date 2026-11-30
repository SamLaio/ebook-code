import { reactive } from 'vue'
import type { ResourceKind } from '../utils/resource-import'

export const resourceDialog = reactive({ visible: false, kind: 'image' as ResourceKind })
export function showResourceDialog(kind: ResourceKind = 'image') { resourceDialog.kind = kind; resourceDialog.visible = true }
