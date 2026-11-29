package furniture.controller;

import java.util.List;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import furniture.model.admin.AdminActivityDto;
import furniture.repository.AdminActivityRepository;

// API thông báo hoạt động của nhân viên cho khu quản trị.
@RestController
@RequestMapping("/api/admin/notifications")
@CrossOrigin(origins = "*")
public class AdminNotificationController {
    private final AdminActivityRepository activities;

    public AdminNotificationController(AdminActivityRepository activities) { this.activities = activities; }

    // GET /api/admin/notifications/activities — Trả hoạt động gần đây để chuông quản trị hiển thị.
    @GetMapping("/activities")
    public List<AdminActivityDto> activities() { return activities.findRecent(); }
}
