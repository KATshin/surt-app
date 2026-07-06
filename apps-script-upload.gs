// Google Apps Script: 큰 원 찾기 게임 앱이 보내는 CSV를 지정한 Drive 폴더에 저장합니다.
//
// [배포 방법]
// 1. https://script.google.com/ 접속 → "새 프로젝트"
// 2. 기본 코드를 지우고 이 파일 내용을 전부 붙여넣기
// 3. FOLDER_ID 값이 아래 Drive 폴더 ID와 맞는지 확인 (이미 맞춰져 있음)
// 4. 오른쪽 위 "배포" → "새 배포" 클릭
// 5. 유형 선택(톱니바퀴)에서 "웹 앱" 선택
// 6. "실행 사용자": 나(본인 계정) / "액세스 권한이 있는 사용자": 모든 사용자  ← 반드시 "모든 사용자"로 설정
// 7. "배포" 클릭 → 권한 승인(본인 계정으로 로그인) → 나오는 "웹 앱 URL"을 복사
// 8. 그 URL을 앱의 app.js 안 CONFIG.UPLOAD_URL 에 붙여넣고 다시 빌드하면 완료

const FOLDER_ID = "1ObFW7eoJBYLQ4mhyJiFJs3Q3WAmcIevR"; // 사용자가 알려준 Drive 폴더

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const filename = (data.filename || "untitled.csv").replace(/[\\/:*?"<>|]/g, "_");
    const content = data.content || "";

    const folder = DriveApp.getFolderById(FOLDER_ID);
    const blob = Utilities.newBlob(content, "text/csv", filename);
    folder.createFile(blob);

    return ContentService.createTextOutput(
      JSON.stringify({ status: "ok", filename: filename })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: "error", message: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
