-- 쓰지 않는 발제 질문 칸을 지운다(#85, 스펙 #79).
-- 되돌릴 수 없다: 옛 값은 백업 파일(12주 보관)에만 남는다. 운영에 적용하기 전에 관리자 화면에서 새 백업을 받는다.
-- 옛 백업을 복원할 때는 questions가 버려진다(dropLegacyMeetingQuestions).
alter table book_meetings drop column questions;
