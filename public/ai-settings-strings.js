import { getLang, LANGS } from '/i18n.js';

const strings = {
  connections: ['Connections', 'Connexions', 'Conexiones', '接続', '연결', '连接', '連線'],
  keys: ['API keys', 'Clés API', 'Claves de API', 'API キー', 'API 키', 'API 密钥', 'API 金鑰'],
  local: ['Local tools', 'Outils locaux', 'Herramientas locales', 'ローカルツール', '로컬 도구', '本机工具', '本機工具'],
  none: ['None detected', 'Aucun outil détecté', 'Ninguna detectada', '未検出', '감지되지 않음', '未检测到', '未偵測到'],
  defaults: ['Default AI', 'IA par défaut', 'IA predeterminada', '既定の AI', '기본 AI', '默认 AI', '預設 AI'],
  quick: ['Quick tasks', 'Tâches rapides', 'Tareas rápidas', '簡単なタスク', '빠른 작업', '即时任务', '即時任務'],
  quickDesc: ['Checks, quizzes, revision plans and more', 'Vérifications, quiz et plans de révision', 'Revisiones, cuestionarios y planes de repaso', 'チェック、クイズ、復習計画など', '검토, 퀴즈, 복습 계획 등', '检查、出题、复习计划等', '檢查、出題、複習計畫等'],
  files: ['Chat and files', 'Discussion et fichiers', 'Chat y archivos', 'チャットとファイル', '채팅 및 파일', '对话与文件', '對話與檔案'],
  filesDesc: ['Chat, coding, PDF summaries and filing', 'Discussion, code, résumés PDF et classement', 'Chat, código, resúmenes PDF y organización', 'チャット、コード、PDF 要約、整理', '채팅, 코딩, PDF 요약 및 정리', '学习助手、编程、PDF 总结和文件整理', '學習助手、程式設計、PDF 摘要和檔案整理'],
  jobs: ['Customize by task', 'Personnaliser par tâche', 'Personalizar por tarea', 'タスク別の設定', '작업별 설정', '按任务调整', '按任務調整'],
  count: ['{n} tasks', '{n} tâches', '{n} tareas', '{n} 件', '작업 {n}개', '{n} 项任务', '{n} 項任務'],
  separate: ['{n} customized', '{n} personnalisées', '{n} personalizadas', '{n} 件を個別設定', '{n}개 개별 설정', '已单独设置 {n} 项', '已單獨設定 {n} 項'],
  keep: ['Changing defaults keeps custom choices and disabled tasks.', 'Les choix personnalisés et les tâches désactivées sont conservés.', 'Se conservan las preferencias por tarea y las tareas desactivadas.', '既定を変更しても個別設定とオフのタスクは維持されます。', '기본 AI를 바꿔도 개별 설정과 꺼진 작업은 유지됩니다.', '更改默认 AI 会保留单独设置和已关闭的任务。', '變更預設 AI 會保留單獨設定和已關閉的任務。'],
  back: ['Back to task', 'Retour à la tâche', 'Volver a la tarea', 'タスクに戻る', '작업으로 돌아가기', '返回任务', '返回任務'],
  reset: ['Use group default', 'Utiliser le réglage du groupe', 'Usar el valor del grupo', 'グループの既定を使用', '그룹 기본값 사용', '跟随默认', '跟隨預設'],
  configured: ['Configured', 'Configuré', 'Configurada', '設定済み', '설정됨', '已设置', '已設定'],
};
export function aiText(key, n) {
  const row = strings[key];
  return (row[LANGS.findIndex(l => l.code === getLang())] || row[0]).replace('{n}', String(n));
}
