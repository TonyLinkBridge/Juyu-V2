-- Session eligibility is constant within a statement; evaluate it once, not per history row.
ALTER POLICY activity_operations_read ON juyu.activity_operations
 USING((SELECT juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id())));
ALTER POLICY activity_sessions_read ON juyu.activity_sessions
 USING((SELECT juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id())));
ALTER POLICY activity_visits_read ON juyu.activity_visits
 USING(member_id=(SELECT juyu.actor_id()) OR (SELECT juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id())));
