-- Bảng lưu yêu cầu liên hệ từ khách hàng để Quản trị viên tiếp nhận và xử lý.
CREATE TABLE IF NOT EXISTS public.contact_requests (
    id BIGSERIAL PRIMARY KEY,
    customer_id BIGINT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150),
    phone VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'IN_PROGRESS', 'RESOLVED')),
    admin_note TEXT,
    handled_by BIGINT,
    handled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contact_requests_status_created
    ON public.contact_requests (status, created_at DESC);
